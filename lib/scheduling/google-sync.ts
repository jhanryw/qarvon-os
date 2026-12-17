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
// Resultado explícito (antes tudo era silencioso): permite avisar o usuário quando o
// evento NÃO foi para o Google. Sincronização é só OS → Google, pela conexão do
// RESPONSÁVEL do compromisso (owner_profile_id); sem responsável ou sem conexão do
// responsável, nada é enviado.
export type GoogleSyncOutcome = { status: "SYNCED" | "NO_OWNER" | "NO_CONNECTION" | "ERROR" | "NOT_APPLICABLE"; notice?: string };
const NO_OWNER: GoogleSyncOutcome = { status: "NO_OWNER", notice: "Compromisso salvo, mas não enviado ao Google Calendar: defina um responsável que tenha conectado o Google." };
const NO_CONN: GoogleSyncOutcome = { status: "NO_CONNECTION", notice: "Compromisso salvo, mas o responsável não tem Google Calendar conectado (ou a conexão foi revogada)." };
const FAILED: GoogleSyncOutcome = { status: "ERROR", notice: "Compromisso salvo, mas o envio ao Google Calendar falhou. Reconecte o Google em Configurações → Agenda e tente novamente." };

export async function syncAppointmentToGoogle(appointment: Appointment): Promise<GoogleSyncOutcome> {
  if (!appointment.owner_profile_id) return NO_OWNER;

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;

  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();

  if (!connection || connection.revoked_at) return NO_CONN;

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
    return { status: "SYNCED" };
  } catch (error) {
    console.error("syncAppointmentToGoogle: falha ao criar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
    return FAILED;
  }
}

export async function updateAppointmentOnGoogle(appointment: Appointment): Promise<GoogleSyncOutcome> {
  if (!appointment.owner_profile_id || !appointment.google_event_id) return { status: "NOT_APPLICABLE" };

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;
  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();
  if (!connection || connection.revoked_at) return NO_CONN;

  try {
    const accessToken = await getValidGoogleAccessToken(appointment.owner_profile_id);
    await patchGoogleEvent(accessToken, connection.calendar_id, appointment.google_event_id, {
      startsAt: appointment.starts_at,
      endsAt: appointment.ends_at,
      timezone: "America/Sao_Paulo",
    });
    return { status: "SYNCED" };
  } catch (error) {
    console.error("updateAppointmentOnGoogle: falha ao atualizar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
    return FAILED;
  }
}

export async function cancelAppointmentOnGoogle(appointment: Appointment): Promise<GoogleSyncOutcome> {
  if (!appointment.owner_profile_id || !appointment.google_event_id) return { status: "NOT_APPLICABLE" };

  const admin = createAdminClient() as unknown as GoogleSyncRpcClient;
  const { data: connection } = await admin
    .from("google_calendar_connections")
    .select("calendar_id, revoked_at")
    .eq("profile_id", appointment.owner_profile_id)
    .maybeSingle();
  if (!connection || connection.revoked_at) return NO_CONN;

  try {
    const accessToken = await getValidGoogleAccessToken(appointment.owner_profile_id);
    await deleteGoogleEvent(accessToken, connection.calendar_id, appointment.google_event_id);
    return { status: "SYNCED" };
  } catch (error) {
    console.error("cancelAppointmentOnGoogle: falha ao apagar evento no Google", {
      appointmentId: appointment.id,
      error: error instanceof Error ? error.message : error,
    });
    return FAILED;
  }
}
