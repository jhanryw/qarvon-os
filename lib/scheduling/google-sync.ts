import { createAdminClient } from "@/lib/supabase/admin";
import { getValidGoogleAccessToken } from "@/lib/google/connection";
import { createGoogleEvent, patchGoogleEvent, deleteGoogleEvent } from "@/lib/google/calendar";
import type { Appointment } from "@/lib/scheduling/types";

interface GoogleSyncRpcClient {
  rpc(
    fn: "set_appointment_google_event",
    args: { p_appointment_id: string; p_google_event_id: string; p_meet_link: string | null },
  ): Promise<{ error: unknown }>;
  from(table: "google_calendar_connections"): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): { maybeSingle(): Promise<{ data: { calendar_id: string; revoked_at: string | null } | null; error: unknown }> };
    };
  };
}

interface LeadEmailClient {
  from(table: "leads"): {
    select(columns: string): {
      eq(column: string, value: string): { maybeSingle(): Promise<{ data: { email: string | null } | null; error: unknown }> };
    };
  };
}

// Decisão do proprietário: Resend não contratado na V1
// (docs/DECISIONS.md) — os convidados externos (lead) são notificados
// pela própria notificação nativa do Google Calendar (sendUpdates=all em
// lib/google/calendar.ts), não por e-mail próprio. Sem efeito quando o
// lead não tem e-mail cadastrado ou o appointment não tem lead_id
// (reunião puramente interna).
async function resolveAttendeeEmails(leadId: string | null): Promise<string[]> {
  if (!leadId) return [];
  const admin = createAdminClient() as unknown as LeadEmailClient;
  const { data } = await admin.from("leads").select("email").eq("id", leadId).maybeSingle();
  return data?.email ? [data.email] : [];
}

// Cria o evento correspondente no Google Calendar (com Google Meet) para
// um appointment já criado no Supabase — chamado DEPOIS que a escrita
// transacional já comitou, nunca antes (mesmo princípio de
// dispatchWonConversion: o compromisso já existe no Qarvon OS
// independente do resultado desta chamada). Nunca lança: integração do
// Google ausente/token revogado/erro de rede ficam só logados — o
// compromisso continua válido sem google_event_id, reconciliável depois
// (docs/specs/06-scheduling.md: "garanta idempotência e tratamento de
// falhas parciais entre o Supabase e a API do Google").
export async function syncAppointmentToGoogle(appointment: Appointment): Promise<void> {
  if (!appointment.owner_profile_id) return;

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;

  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();

  if (!connection || connection.revoked_at) return;

  try {
    const accessToken = await getValidGoogleAccessToken(appointment.owner_profile_id);
    const attendeeEmails = await resolveAttendeeEmails(appointment.lead_id);
    const result = await createGoogleEvent(accessToken, {
      calendarId: connection.calendar_id,
      title: appointment.title,
      description: appointment.description ?? undefined,
      startsAt: appointment.starts_at,
      endsAt: appointment.ends_at,
      timezone: "America/Sao_Paulo",
      attendeeEmails,
      createMeetLink: appointment.source === "PUBLIC_BOOKING",
    });

    await admin.rpc("set_appointment_google_event", {
      p_appointment_id: appointment.id,
      p_google_event_id: result.googleEventId,
      p_meet_link: result.meetLink,
    });
  } catch (error) {
    console.error("syncAppointmentToGoogle: falha ao criar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
  }
}

export async function updateAppointmentOnGoogle(appointment: Appointment): Promise<void> {
  if (!appointment.owner_profile_id || !appointment.google_event_id) return;

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;
  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();
  if (!connection || connection.revoked_at) return;

  try {
    const accessToken = await getValidGoogleAccessToken(appointment.owner_profile_id);
    await patchGoogleEvent(accessToken, connection.calendar_id, appointment.google_event_id, {
      startsAt: appointment.starts_at,
      endsAt: appointment.ends_at,
      timezone: "America/Sao_Paulo",
    });
  } catch (error) {
    console.error("updateAppointmentOnGoogle: falha ao atualizar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
  }
}

export async function cancelAppointmentOnGoogle(appointment: Appointment): Promise<void> {
  if (!appointment.owner_profile_id || !appointment.google_event_id) return;

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;
  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();
  if (!connection || connection.revoked_at) return;

  try {
    const accessToken = await getValidGoogleAccessToken(appointment.owner_profile_id);
    await deleteGoogleEvent(accessToken, connection.calendar_id, appointment.google_event_id);
  } catch (error) {
    console.error("cancelAppointmentOnGoogle: falha ao apagar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
  }
}
