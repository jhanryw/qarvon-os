import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getValidGoogleAccessToken } from "@/lib/google/connection";
import { createGoogleEvent, deleteGoogleEvent, getGoogleEvent, googleErrorStatus, patchGoogleEvent } from "@/lib/google/calendar";
import { deriveManageToken } from "@/lib/scheduling/tokens";
import { publicFormsHost } from "@/lib/public-forms/host-routing";

export interface SyncOutcome { status: "SYNCED" | "FAILED"; error?: string; meetLink?: string | null }

type Db = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: { message: string } | null }>; from(table: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as unknown as Db;

export function publicBookingBaseUrl(): string {
  const configured = process.env.PUBLIC_BOOKING_BASE_URL?.trim().replace(/\/$/, "");
  return configured || `https://${publicFormsHost()}`;
}

// Google exige ids base32hex (0-9a-v): o UUID sem hífens atende e torna a criação idempotente.
export const googleEventIdFor = (bookingId: string) => bookingId.replace(/-/g, "").toLowerCase();

async function record(bookingId: string, status: "SYNCED" | "FAILED" | "NOT_REQUIRED", error: string | null, eventId: string | null, meet: string | null) {
  const { error: e } = await db().rpc("set_booking_sync", { p_booking_id: bookingId, p_sync_status: status, p_error: error, p_google_event_id: eventId, p_meet_link: meet });
  if (e) console.error("booking: não foi possível registrar o estado de sincronização", { bookingId });
}

/**
 * Leva o estado da reserva ao Google Calendar (criar / atualizar / apagar) de forma idempotente e registra o
 * resultado REAL. Nunca lança: a reserva interna já existe e continua bloqueando o horário.
 */
export async function syncBooking(bookingId: string): Promise<SyncOutcome> {
  const { data: b } = await db().from("public_bookings").select("id, booking_type_id, appointment_id, invitee_email, status, idempotency_key").eq("id", bookingId).maybeSingle();
  if (!b) return { status: "FAILED", error: "reserva não encontrada" };
  const { data: a } = await db().from("appointments").select("id, title, starts_at, ends_at, owner_profile_id, google_event_id, meet_link, location").eq("id", b.appointment_id).maybeSingle();
  const { data: t } = await db().from("booking_types").select("id, name, timezone, create_meet, modality, location, owner_profile_id").eq("id", b.booking_type_id).maybeSingle();
  if (!a || !t) return { status: "FAILED", error: "compromisso não encontrado" };

  const { data: conn } = await db().from("google_calendar_connections").select("calendar_id, revoked_at").eq("profile_id", a.owner_profile_id).maybeSingle();
  if (!conn || conn.revoked_at) {
    if (b.status === "CANCELLED" && !a.google_event_id) { await record(bookingId, "NOT_REQUIRED", null, null, null); return { status: "SYNCED" }; }
    const msg = "Responsável sem Google Calendar conectado: o convite não foi enviado.";
    await record(bookingId, "FAILED", msg, null, null);
    return { status: "FAILED", error: msg };
  }

  try {
    const accessToken = await getValidGoogleAccessToken(a.owner_profile_id);
    if (b.status === "CANCELLED") {
      if (a.google_event_id) await deleteGoogleEvent(accessToken, conn.calendar_id, a.google_event_id);
      await record(bookingId, "SYNCED", null, null, null);
      return { status: "SYNCED" };
    }
    const manageLink = `${publicBookingBaseUrl()}/agendar/gerenciar/${deriveManageToken(b.booking_type_id, b.idempotency_key)}`;
    const description = `${t.name}\nPara reagendar ou cancelar: ${manageLink}`;
    const isOnline = t.modality === "ONLINE";
    let eventId: string = a.google_event_id ?? googleEventIdFor(b.id);
    let meet: string | null = a.meet_link ?? null;

    if (a.google_event_id) {
      await patchGoogleEvent(accessToken, conn.calendar_id, a.google_event_id, { startsAt: a.starts_at, endsAt: a.ends_at, timezone: t.timezone, description, attendeeEmails: [b.invitee_email] });
    } else {
      try {
        const created = await createGoogleEvent(accessToken, {
          calendarId: conn.calendar_id, title: a.title, description, startsAt: a.starts_at, endsAt: a.ends_at, timezone: t.timezone,
          attendeeEmails: [b.invitee_email], createMeetLink: isOnline && t.create_meet, eventId, location: a.location ?? undefined,
        });
        eventId = created.googleEventId; meet = created.meetLink;
      } catch (e) {
        if (googleErrorStatus(e) !== 409) throw e;
        // o evento já existe (tentativa anterior concluída no Google, mas não registrada aqui): adota, não duplica
        const existing = await getGoogleEvent(accessToken, conn.calendar_id, eventId);
        meet = existing.hangoutLink ?? meet;
        await patchGoogleEvent(accessToken, conn.calendar_id, eventId, { startsAt: a.starts_at, endsAt: a.ends_at, timezone: t.timezone, description, attendeeEmails: [b.invitee_email] });
      }
    }
    await record(bookingId, "SYNCED", null, eventId, meet);
    return { status: "SYNCED", meetLink: meet };
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/\s+/g, " ").slice(0, 200) : "erro desconhecido";
    console.error("booking: sincronização com o Google falhou", { bookingId, status: googleErrorStatus(e) ?? null });
    await record(bookingId, "FAILED", msg, null, null);
    return { status: "FAILED", error: msg };
  }
}

/** Compromisso ligado a uma reserva pública? Então a sincronização passa pelo mesmo caminho idempotente (e atualiza o estado). */
export async function syncBookingForAppointment(appointmentId: string): Promise<(SyncOutcome & { notice?: string }) | null> {
  const { data: b } = await db().from("public_bookings").select("id").eq("appointment_id", appointmentId).maybeSingle();
  if (!b) return null;
  const outcome = await syncBooking(b.id);
  return outcome.status === "FAILED"
    ? { ...outcome, notice: "Alteração salva, mas o convite do Google não foi atualizado. Use “Reenviar ao Google” em Agenda → Agendamentos online." }
    : outcome;
}
