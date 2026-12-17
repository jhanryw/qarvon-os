import { dispatchFormMetaEvent } from "@/lib/public-forms/meta-capi";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { generateBookingToken, hashBookingToken } from "@/lib/scheduling/tokens";
import { computeAvailableSlots, type AvailabilitySettings } from "@/lib/scheduling/availability";
import { getGoogleFreeBusy } from "@/lib/google/calendar";
import { getValidGoogleAccessToken } from "@/lib/google/connection";
import { syncAppointmentToGoogle, cancelAppointmentOnGoogle } from "@/lib/scheduling/google-sync";
import { sendBookingEmail } from "@/lib/scheduling/email";
import { mapQarvonError, AppError } from "@/lib/errors";
import type { Appointment } from "@/lib/scheduling/types";

const LINK_EXPIRES_DAYS = 14;
const ACTION_TOKEN_EXPIRES_DAYS = 30;

interface IssueLinkRpcClient {
  rpc(
    fn: "create_public_booking_link",
    args: { p_lead_id: string; p_token_hash: string; p_expires_at: string },
  ): Promise<{ data: string | null; error: { message: string } | null }>;
}

// Chamado por uma server action autenticada do CRM (ex.: botão "Enviar
// agenda" na página do lead) depois que o lead é qualificado — "acesso
// após a conclusão e qualificação do formulário comercial"
// (docs/specs/06-scheduling.md). Devolve a URL completa; o token em texto
// puro nunca é persistido (só o hash, via RPC).
export async function issuePublicBookingLink(leadId: string, baseUrl: string): Promise<string> {
  const { token, hash } = generateBookingToken();
  const expiresAt = new Date(Date.now() + LINK_EXPIRES_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const supabase = (await createSupabaseClient()) as unknown as IssueLinkRpcClient;
  const { error } = await supabase.rpc("create_public_booking_link", {
    p_lead_id: leadId,
    p_token_hash: hash,
    p_expires_at: expiresAt,
  });
  if (error) throw mapQarvonError(error, "Falha ao gerar o link de agendamento.");

  return `${baseUrl}/agendar/${token}`;
}

interface IssueLinkSystemRpcClient {
  rpc(
    fn: "create_public_booking_link_system",
    args: { p_lead_id: string; p_token_hash: string; p_expires_at: string },
  ): Promise<{ data: string | null; error: { message: string } | null }>;
}

// Variante de issuePublicBookingLink para o contexto do webhook de intake
// (sem sessão de usuário) — disparada automaticamente assim que um lead
// qualificado é criado (lib/events/dispatch.ts), para o fluxo "formulário
// → qualificação → link de agendamento" sem exigir o clique manual no
// CRM (que continua disponível como alternativa). Usa o client admin
// (service role) porque não há auth.uid() neste contexto — a RPC
// correspondente (create_public_booking_link_system) resolve
// organization_id a partir do próprio lead, nunca confia em parâmetro.
export async function issuePublicBookingLinkSystem(leadId: string, baseUrl: string): Promise<string> {
  const { token, hash } = generateBookingToken();
  const expiresAt = new Date(Date.now() + LINK_EXPIRES_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const admin = createAdminClient() as unknown as IssueLinkSystemRpcClient;
  const { error } = await admin.rpc("create_public_booking_link_system", {
    p_lead_id: leadId,
    p_token_hash: hash,
    p_expires_at: expiresAt,
  });
  if (error) throw mapQarvonError(error, "Falha ao gerar o link de agendamento automático.");

  return `${baseUrl}/agendar/${token}`;
}

interface BookingContextRpcClient {
  rpc(
    fn: "get_public_booking_link_context",
    args: { p_token_hash: string },
  ): Promise<{
    data:
      | Array<{
          link_id: string;
          organization_id: string;
          lead_id: string;
          lead_name: string;
          status: "PENDING" | "USED" | "EXPIRED" | "CANCELLED";
          expires_at: string;
          responsible_profile_id: string | null;
          timezone: string | null;
          weekly_hours: AvailabilitySettings["weeklyHours"] | null;
          meeting_duration_minutes: number | null;
          buffer_minutes: number | null;
          min_notice_hours: number | null;
          max_days_ahead: number | null;
          event_title_template: string | null;
        }>
      | null;
    error: { message: string } | null;
  }>;
  rpc(
    fn: "get_public_booking_busy_slots",
    args: { p_token_hash: string; p_from: string; p_to: string },
  ): Promise<{ data: Array<{ starts_at: string; ends_at: string }> | null; error: { message: string } | null }>;
  rpc(
    fn: "book_public_appointment",
    args: { p_token_hash: string; p_starts_at: string; p_ends_at: string },
  ): Promise<{ data: Appointment | null; error: { message: string } | null }>;
  from(table: "google_calendar_connections"): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): { maybeSingle(): Promise<{ data: { calendar_id: string; revoked_at: string | null } | null; error: unknown }> };
    };
  };
}

export interface PublicBookingContext {
  leadId: string;
  leadName: string;
  status: "PENDING" | "USED" | "EXPIRED" | "CANCELLED";
  responsibleProfileId: string | null;
  settings: AvailabilitySettings | null;
}

export async function getPublicBookingContext(rawToken: string): Promise<PublicBookingContext> {
  const admin = createAdminClient() as unknown as BookingContextRpcClient;
  const hash = hashBookingToken(rawToken);
  const { data, error } = await admin.rpc("get_public_booking_link_context", { p_token_hash: hash });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao carregar o link de agendamento.", error);
  const row = data?.[0];
  if (!row) throw new AppError("BOOKING_LINK_INVALID", "Link de agendamento inválido.");

  const settings: AvailabilitySettings | null =
    row.responsible_profile_id &&
    row.timezone &&
    row.weekly_hours &&
    row.meeting_duration_minutes != null &&
    row.buffer_minutes != null &&
    row.min_notice_hours != null &&
    row.max_days_ahead != null
      ? {
          timezone: row.timezone,
          weeklyHours: row.weekly_hours,
          meetingDurationMinutes: row.meeting_duration_minutes,
          bufferMinutes: row.buffer_minutes,
          minNoticeHours: row.min_notice_hours,
          maxDaysAhead: row.max_days_ahead,
        }
      : null;

  return {
    leadId: row.lead_id,
    leadName: row.lead_name,
    status: row.status,
    responsibleProfileId: row.responsible_profile_id,
    settings,
  };
}

// Disponibilidade real = regras configuradas - compromissos já no Qarvon
// OS - freebusy do Google do responsável (quando conectado). Se o
// responsável não conectou o Google ainda, a disponibilidade é calculada
// só com o que o Qarvon OS já sabe (appointments) — degrada, não quebra.
export async function getPublicAvailableSlots(rawToken: string): Promise<{ startsAt: string; endsAt: string }[]> {
  const context = await getPublicBookingContext(rawToken);
  if (!context.settings || !context.responsibleProfileId) return [];
  if (context.status !== "PENDING") return [];

  const admin = createAdminClient() as unknown as BookingContextRpcClient;
  const hash = hashBookingToken(rawToken);
  const now = new Date();
  const horizon = new Date(now.getTime() + context.settings.maxDaysAhead * 24 * 60 * 60 * 1000);

  const { data: dbBusy, error } = await admin.rpc("get_public_booking_busy_slots", {
    p_token_hash: hash,
    p_from: now.toISOString(),
    p_to: horizon.toISOString(),
  });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar horários ocupados.", error);

  const busy = (dbBusy ?? []).map((row) => ({ start: new Date(row.starts_at), end: new Date(row.ends_at) }));

  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", context.responsibleProfileId)
    .maybeSingle();

  if (connection && !connection.revoked_at) {
    try {
      const accessToken = await getValidGoogleAccessToken(context.responsibleProfileId);
      const googleBusy = await getGoogleFreeBusy(accessToken, connection.calendar_id, now.toISOString(), horizon.toISOString());
      for (const slot of googleBusy) {
        busy.push({ start: new Date(slot.start), end: new Date(slot.end) });
      }
    } catch (error) {
      console.error("getPublicAvailableSlots: falha ao consultar freebusy do Google", error);
    }
  }

  const slots = computeAvailableSlots(context.settings, busy, now);
  return slots.map((slot) => ({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString() }));
}

export async function bookPublicAppointment(
  rawToken: string,
  startsAt: string,
  endsAt: string,
): Promise<Appointment> {
  const admin = createAdminClient() as unknown as BookingContextRpcClient;
  const hash = hashBookingToken(rawToken);

  const { data: appointment, error } = await admin.rpc("book_public_appointment", {
    p_token_hash: hash,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
  });
  if (error) throw mapQarvonError(error, "Falha ao confirmar o agendamento.");
  if (!appointment) throw new AppError("DATABASE_ERROR", "Falha ao confirmar o agendamento.");

  await syncAppointmentToGoogle(appointment);
  if (appointment.lead_id) await dispatchFormMetaEvent({ leadId: appointment.lead_id, milestone: "SCHEDULED" });

  const { token: cancelToken } = generateBookingToken();
  const { token: rescheduleToken } = generateBookingToken();
  await createActionTokens(appointment.id, cancelToken, rescheduleToken);

  const context = await getPublicBookingContext(rawToken).catch(() => null);
  const leadEmail = appointment.lead_id ? await getLeadEmail(appointment.lead_id) : null;
  await sendBookingEmail({
    to: leadEmail,
    subject: `Reunião confirmada — ${new Date(appointment.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    bodyText:
      `Olá${context ? ` ${context.leadName}` : ""}, sua reunião foi confirmada para ` +
      `${new Date(appointment.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (horário de Brasília).\n\n` +
      (appointment.meet_link ? `Link do Google Meet: ${appointment.meet_link}\n\n` : "") +
      `Cancelar: /agendar/cancelar/${cancelToken}\nReagendar: /agendar/reagendar/${rescheduleToken}`,
  });

  return appointment;
}

interface ActionTokenRpcClient {
  rpc(
    fn: "create_appointment_action_token",
    args: { p_appointment_id: string; p_action: "CANCEL" | "RESCHEDULE"; p_token_hash: string; p_expires_at: string },
  ): Promise<{ error: unknown }>;
}

async function createActionTokens(appointmentId: string, cancelToken: string, rescheduleToken: string): Promise<void> {
  const admin = createAdminClient() as unknown as ActionTokenRpcClient;
  const expiresAt = new Date(Date.now() + ACTION_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000).toISOString();

  await admin.rpc("create_appointment_action_token", {
    p_appointment_id: appointmentId,
    p_action: "CANCEL",
    p_token_hash: hashBookingToken(cancelToken),
    p_expires_at: expiresAt,
  });
  await admin.rpc("create_appointment_action_token", {
    p_appointment_id: appointmentId,
    p_action: "RESCHEDULE",
    p_token_hash: hashBookingToken(rescheduleToken),
    p_expires_at: expiresAt,
  });
}

interface LeadEmailClient {
  from(table: "leads"): {
    select(columns: string): {
      eq(column: string, value: string): { maybeSingle(): Promise<{ data: { email: string | null } | null; error: unknown }> };
    };
  };
}

async function getLeadEmail(leadId: string): Promise<string | null> {
  const admin = createAdminClient() as unknown as LeadEmailClient;
  const { data } = await admin.from("leads").select("email").eq("id", leadId).maybeSingle();
  return data?.email ?? null;
}

interface RescheduleContextRpcClient {
  rpc(
    fn: "get_appointment_action_context",
    args: { p_token_hash: string },
  ): Promise<{
    data:
      | Array<{
          appointment_id: string;
          action: "CANCEL" | "RESCHEDULE";
          expires_at: string;
          used_at: string | null;
          organization_id: string;
          owner_profile_id: string | null;
          timezone: string | null;
          weekly_hours: AvailabilitySettings["weeklyHours"] | null;
          meeting_duration_minutes: number | null;
          buffer_minutes: number | null;
          min_notice_hours: number | null;
          max_days_ahead: number | null;
        }>
      | null;
    error: { message: string } | null;
  }>;
  rpc(
    fn: "get_reschedule_busy_slots",
    args: { p_token_hash: string; p_from: string; p_to: string },
  ): Promise<{ data: Array<{ starts_at: string; ends_at: string }> | null; error: { message: string } | null }>;
}

export async function getRescheduleAvailableSlots(rawToken: string): Promise<{ startsAt: string; endsAt: string }[]> {
  const admin = createAdminClient() as unknown as RescheduleContextRpcClient;
  const hash = hashBookingToken(rawToken);

  const { data, error } = await admin.rpc("get_appointment_action_context", { p_token_hash: hash });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao carregar o link de reagendamento.", error);
  const row = data?.[0];
  if (!row || row.action !== "RESCHEDULE" || row.used_at || new Date(row.expires_at) < new Date()) {
    throw new AppError("BOOKING_LINK_INVALID", "Link de reagendamento inválido.");
  }
  if (!row.timezone || !row.weekly_hours || row.meeting_duration_minutes == null || !row.owner_profile_id) {
    return [];
  }

  const settings: AvailabilitySettings = {
    timezone: row.timezone,
    weeklyHours: row.weekly_hours,
    meetingDurationMinutes: row.meeting_duration_minutes,
    bufferMinutes: row.buffer_minutes ?? 0,
    minNoticeHours: row.min_notice_hours ?? 12,
    maxDaysAhead: row.max_days_ahead ?? 30,
  };

  const now = new Date();
  const horizon = new Date(now.getTime() + settings.maxDaysAhead * 24 * 60 * 60 * 1000);
  const { data: dbBusy } = await admin.rpc("get_reschedule_busy_slots", {
    p_token_hash: hash,
    p_from: now.toISOString(),
    p_to: horizon.toISOString(),
  });
  const busy = (dbBusy ?? []).map((row) => ({ start: new Date(row.starts_at), end: new Date(row.ends_at) }));

  try {
    const accessToken = await getValidGoogleAccessToken(row.owner_profile_id);
    const connectionAdmin = createAdminClient() as unknown as BookingContextRpcClient;
    const { data: connection } = await connectionAdmin
      .from("google_calendar_connections")
      .select("calendar_id, revoked_at")
      .eq("profile_id", row.owner_profile_id)
      .maybeSingle();
    if (connection && !connection.revoked_at) {
      const googleBusy = await getGoogleFreeBusy(accessToken, connection.calendar_id, now.toISOString(), horizon.toISOString());
      for (const slot of googleBusy) busy.push({ start: new Date(slot.start), end: new Date(slot.end) });
    }
  } catch (error) {
    console.error("getRescheduleAvailableSlots: falha ao consultar freebusy do Google", error);
  }

  const slots = computeAvailableSlots(settings, busy, now);
  return slots.map((slot) => ({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString() }));
}

interface CancelByTokenRpcClient {
  rpc(fn: "cancel_appointment_by_token", args: { p_token_hash: string }): Promise<{ data: Appointment | null; error: { message: string } | null }>;
  rpc(
    fn: "reschedule_appointment_by_token",
    args: { p_token_hash: string; p_starts_at: string; p_ends_at: string },
  ): Promise<{ data: Appointment | null; error: { message: string } | null }>;
}

export async function cancelPublicAppointmentByToken(rawToken: string): Promise<Appointment> {
  const admin = createAdminClient() as unknown as CancelByTokenRpcClient;
  const { data, error } = await admin.rpc("cancel_appointment_by_token", { p_token_hash: hashBookingToken(rawToken) });
  if (error) throw mapQarvonError(error, "Falha ao cancelar o agendamento.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao cancelar o agendamento.");
  await cancelAppointmentOnGoogle(data);
  return data;
}

export async function reschedulePublicAppointmentByToken(
  rawToken: string,
  startsAt: string,
  endsAt: string,
): Promise<Appointment> {
  const admin = createAdminClient() as unknown as CancelByTokenRpcClient;
  const { data, error } = await admin.rpc("reschedule_appointment_by_token", {
    p_token_hash: hashBookingToken(rawToken),
    p_starts_at: startsAt,
    p_ends_at: endsAt,
  });
  if (error) throw mapQarvonError(error, "Falha ao reagendar.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao reagendar.");
  await syncAppointmentToGoogle(data);
  return data;
}
