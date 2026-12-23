import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getValidGoogleAccessToken } from "@/lib/google/connection";
import { getGoogleFreeBusy } from "@/lib/google/calendar";
import { computeBookingSlots, type Busy, type BookingException, type BookingRules } from "@/lib/scheduling/booking-slots";
import { deriveManageToken, generateBookingToken, hashBookingToken } from "@/lib/scheduling/tokens";
import { syncBooking, type SyncOutcome } from "@/lib/scheduling/booking-sync";
import { dispatchFormMetaEvent } from "@/lib/public-forms/meta-capi";

export type BookingErrorCode = "NOT_FOUND" | "SLOT_UNAVAILABLE" | "AVAILABILITY_UNVERIFIABLE" | "INVALID_INPUT" | "LINK_INVALID";
export class BookingError extends Error {
  constructor(readonly code: BookingErrorCode, message: string) { super(message); this.name = "BookingError"; }
}

export interface BookingTypePublic {
  id: string; slug: string; name: string; description: string | null; owner_profile_id: string; owner_name: string;
  organization_name?: string | null; logo_url?: string | null;
  duration_minutes: number; weekly_hours: Record<string, [string, string][]>; buffer_before_minutes: number; buffer_after_minutes: number;
  min_notice_hours: number; max_days_ahead: number; slot_interval_minutes: number; daily_limit: number | null; timezone: string;
  modality: "ONLINE" | "IN_PERSON"; location: string | null; create_meet: boolean; exceptions: BookingException[];
}

type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> };
type Db = Rpc & { from(table: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
const db = () => createAdminClient() as unknown as Db;

function mapRpcError(message: string): BookingError {
  if (message === "QARVON_BOOKING_SLOT_UNAVAILABLE") return new BookingError("SLOT_UNAVAILABLE", "Esse horário acabou de ficar indisponível. Escolha outro.");
  if (message === "QARVON_BOOKING_LINK_INVALID") return new BookingError("LINK_INVALID", "Link inválido ou expirado.");
  if (message === "QARVON_INVALID_INPUT") return new BookingError("INVALID_INPUT", "Confira nome e e-mail.");
  return new BookingError("INVALID_INPUT", "Não foi possível concluir. Tente novamente.");
}

export async function getBookingTypePublic(slug: string): Promise<BookingTypePublic | null> {
  const { data, error } = await db().rpc("get_booking_type_public", { p_slug: slug });
  if (error) throw new Error("booking_type_lookup_failed");
  return (data as BookingTypePublic | null) ?? null;
}

export const toRules = (t: BookingTypePublic): BookingRules => ({
  timezone: t.timezone, weeklyHours: t.weekly_hours, durationMinutes: t.duration_minutes, bufferBeforeMinutes: t.buffer_before_minutes,
  bufferAfterMinutes: t.buffer_after_minutes, minNoticeHours: t.min_notice_hours, maxDaysAhead: t.max_days_ahead,
  slotIntervalMinutes: t.slot_interval_minutes, dailyLimit: t.daily_limit, exceptions: t.exceptions,
});

/** Ocupação do responsável: compromissos do OS + Google (apenas intervalos). Falha do Google ⇒ NÃO oferece horários. */
export async function loadBusy(t: BookingTypePublic, from: Date, to: Date, excludeAppointmentId?: string): Promise<{ busy: Busy[]; typeStarts: Date[] }> {
  const { data, error } = await db().rpc("get_booking_busy", { p_type_id: t.id, p_from: from.toISOString(), p_to: to.toISOString(), p_exclude_appointment: excludeAppointmentId ?? null });
  if (error) throw new BookingError("AVAILABILITY_UNVERIFIABLE", "Não foi possível consultar a agenda.");
  const rows = (data ?? []) as Array<{ starts_at: string; ends_at: string; is_type_booking: boolean }>;
  const busy: Busy[] = rows.map((r) => ({ start: new Date(r.starts_at), end: new Date(r.ends_at) }));
  const typeStarts = rows.filter((r) => r.is_type_booking).map((r) => new Date(r.starts_at));

  const { data: conn } = await db().from("google_calendar_connections").select("calendar_id, revoked_at").eq("profile_id", t.owner_profile_id).maybeSingle();
  if (conn) {
    // há conexão: precisamos conseguir ler o Google, senão qualquer horário poderia estar ocupado
    if (conn.revoked_at) throw new BookingError("AVAILABILITY_UNVERIFIABLE", "Agenda do responsável indisponível.");
    try {
      const token = await getValidGoogleAccessToken(t.owner_profile_id);
      for (const s of await getGoogleFreeBusy(token, conn.calendar_id, from.toISOString(), to.toISOString())) busy.push({ start: new Date(s.start), end: new Date(s.end) });
    } catch (e) {
      console.error("booking: freebusy do Google falhou", { type: t.id, error: e instanceof Error ? e.message.slice(0, 200) : "erro" });
      throw new BookingError("AVAILABILITY_UNVERIFIABLE", "Agenda do responsável indisponível.");
    }
  }
  return { busy, typeStarts };
}

export async function listSlots(t: BookingTypePublic, now = new Date(), excludeAppointmentId?: string): Promise<Array<{ startsAt: string; endsAt: string }>> {
  const to = new Date(now.getTime() + (t.max_days_ahead + 1) * 86_400_000);
  const { busy, typeStarts } = await loadBusy(t, now, to, excludeAppointmentId);
  return computeBookingSlots(toRules(t), busy, typeStarts, now).map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() }));
}

export interface BookInput {
  slug: string; startsAt: string; name: string; email: string; phone?: string | null; idempotencyKey: string;
  linkToken?: string | null; attribution?: Record<string, string>;
}
export interface BookResult { bookingId: string; startsAt: string; endsAt: string; manageToken: string; sync: "SYNCED" | "FAILED"; duplicate: boolean; meetLink: string | null }

export async function createBooking(input: BookInput, now = new Date()): Promise<BookResult> {
  const t = await getBookingTypePublic(input.slug);
  if (!t) throw new BookingError("NOT_FOUND", "Link de agendamento indisponível.");
  const manageToken = deriveManageToken(t.id, input.idempotencyKey);
  const start = new Date(input.startsAt);
  if (Number.isNaN(start.getTime())) throw new BookingError("INVALID_INPUT", "Horário inválido.");
  const end = new Date(start.getTime() + t.duration_minutes * 60_000);

  // retry/duplo clique: a mesma chave devolve a mesma reserva (sem revalidar o horário que ela própria ocupa)
  const dup = await findByIdempotency(t.id, input.idempotencyKey);
  if (dup) return { bookingId: dup.id, startsAt: dup.starts_at, endsAt: dup.ends_at, manageToken, sync: dup.sync_status === "SYNCED" ? "SYNCED" : "FAILED", duplicate: true, meetLink: dup.meet_link };

  // revalida no servidor, com dados frescos (inclui o Google), imediatamente antes de confirmar
  const fresh = await listSlots(t, now);
  if (!fresh.some((s) => new Date(s.startsAt).getTime() === start.getTime())) throw new BookingError("SLOT_UNAVAILABLE", "Esse horário acabou de ficar indisponível. Escolha outro.");

  const { data, error } = await db().rpc("create_public_booking", {
    p_slug: t.slug, p_starts_at: start.toISOString(), p_ends_at: end.toISOString(), p_idempotency_key: input.idempotencyKey,
    p_invitee: { name: input.name, email: input.email, phone: input.phone ?? null },
    p_link_token_hash: input.linkToken ? hashBookingToken(input.linkToken) : null,
    p_attribution: input.attribution ?? {}, p_manage_token_hash: hashBookingToken(manageToken),
  });
  if (error) throw mapRpcError(error.message);
  const r = data as { booking_id: string; lead_id: string; duplicate: boolean };

  const outcome = await syncBooking(r.booking_id);
  if (!r.duplicate) {
    try { await dispatchFormMetaEvent({ leadId: r.lead_id, milestone: "SCHEDULED" }); } catch { /* nunca bloqueia a confirmação */ }
  }
  return { bookingId: r.booking_id, startsAt: start.toISOString(), endsAt: end.toISOString(), manageToken, sync: outcome.status === "SYNCED" ? "SYNCED" : "FAILED", duplicate: r.duplicate, meetLink: outcome.meetLink ?? null };
}

async function findByIdempotency(typeId: string, key: string) {
  const { data } = await db().from("public_bookings").select("id, sync_status, appointment_id").eq("booking_type_id", typeId).eq("idempotency_key", key).maybeSingle();
  if (!data) return null;
  const { data: a } = await db().from("appointments").select("starts_at, ends_at, meet_link").eq("id", data.appointment_id).maybeSingle();
  return a ? { id: data.id as string, sync_status: data.sync_status as string, starts_at: a.starts_at as string, ends_at: a.ends_at as string, meet_link: (a.meet_link as string | null) ?? null } : null;
}

// ---------------------------------------------------------------------------
// Gerenciamento pelo visitante (link opaco)
// ---------------------------------------------------------------------------
export interface ManageContext {
  booking_id: string; status: "CONFIRMED" | "CANCELLED"; sync_status: string; invitee_name: string; starts_at: string; ends_at: string;
  appointment_id: string; booking_type_slug: string; meet_link: string | null; type_name: string; timezone: string; location: string | null;
  modality: string; owner_name: string; organization_name?: string | null; logo_url?: string | null;
}
export async function getManageContext(token: string): Promise<ManageContext | null> {
  const { data, error } = await db().rpc("get_booking_manage_context", { p_token_hash: hashBookingToken(token) });
  if (error) throw new Error("manage_lookup_failed");
  return (data as ManageContext | null) ?? null;
}

export async function listRescheduleSlots(token: string, now = new Date()) {
  const ctx = await getManageContext(token);
  if (!ctx || ctx.status !== "CONFIRMED") throw new BookingError("LINK_INVALID", "Este agendamento não pode mais ser alterado.");
  const t = await getBookingTypePublic(ctx.booking_type_slug);
  if (!t) throw new BookingError("NOT_FOUND", "Link de agendamento indisponível.");
  return { ctx, slots: await listSlots(t, now, ctx.appointment_id) };
}

export async function rescheduleBooking(token: string, startsAt: string, now = new Date()): Promise<{ startsAt: string; endsAt: string; sync: SyncOutcome["status"] }> {
  const { ctx, slots } = await listRescheduleSlots(token, now);
  const start = new Date(startsAt);
  const match = slots.find((s) => new Date(s.startsAt).getTime() === start.getTime());
  if (!match) throw new BookingError("SLOT_UNAVAILABLE", "Esse horário acabou de ficar indisponível. Escolha outro.");
  const { error } = await db().rpc("reschedule_booking_by_manage_token", { p_token_hash: hashBookingToken(token), p_starts_at: match.startsAt, p_ends_at: match.endsAt });
  if (error) throw mapRpcError(error.message);
  const outcome = await syncBooking(ctx.booking_id); // atualiza o MESMO evento (sem duplicar) e notifica o convidado
  return { startsAt: match.startsAt, endsAt: match.endsAt, sync: outcome.status };
}

export async function cancelBooking(token: string): Promise<{ sync: SyncOutcome["status"] }> {
  const { data, error } = await db().rpc("cancel_booking_by_manage_token", { p_token_hash: hashBookingToken(token), p_reason: null });
  if (error) throw mapRpcError(error.message);
  const r = data as { booking_id: string };
  const outcome = await syncBooking(r.booking_id);
  return { sync: outcome.status };
}

// ---------------------------------------------------------------------------
// Formulário → agendamento (token opaco ligado à sessão)
// ---------------------------------------------------------------------------
export interface SessionContext { booking_type_slug: string; name: string | null; email: string | null; phone: string | null }
export async function getSessionContext(linkToken: string): Promise<SessionContext | null> {
  const { data, error } = await db().rpc("get_booking_session_context", { p_token_hash: hashBookingToken(linkToken) });
  if (error) throw new Error("session_context_failed");
  return (data as SessionContext | null) ?? null;
}

export async function issueSessionLink(formSlug: string, sessionKey: string): Promise<{ url: string } | { error: string }> {
  const { token, hash } = generateBookingToken();
  const { data, error } = await db().rpc("issue_booking_session_link", { p_form_slug: formSlug, p_session_key: sessionKey, p_token_hash: hash, p_expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() });
  if (error) throw new Error("issue_link_failed");
  const r = data as { ok?: boolean; booking_type_slug?: string; error?: string } | null;
  if (!r) return { error: "not_found" };
  if (!r.ok || !r.booking_type_slug) return { error: r.error ?? "unavailable" };
  return { url: `/agendar/${r.booking_type_slug}?s=${token}` };
}
