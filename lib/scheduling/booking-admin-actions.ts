"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getValidGoogleAccessToken } from "@/lib/google/connection";
import { getGoogleFreeBusy } from "@/lib/google/calendar";
import { syncBooking } from "@/lib/scheduling/booking-sync";
import { guardAction, newDiagnosticId } from "@/lib/observability/action-guard";
import { schedulingErrorMessage } from "@/lib/scheduling/validation-messages";

export interface AdminActionResult { status: "success" | "error"; message?: string }

// Campo numérico: vazio/nulo vira "ausente" (nunca zero) para a mensagem pedir o valor, em vez de acusar "mínimo 5".
const toNumber = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : Number(v));
const intField = (min: number, max: number) => z.preprocess(toNumber, z.number().int().min(min).max(max));
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const typeSchema = z.object({
  id: z.string().uuid().nullable(),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).optional().nullable(),
  ownerProfileId: z.string().uuid(),
  publicHostName: z.string().trim().max(80).optional().nullable(),
  durationMinutes: intField(5, 480),
  weeklyHours: z.record(z.string().regex(/^[0-6]$/), z.array(z.tuple([hhmm, hhmm])).max(6)),
  bufferBeforeMinutes: intField(0, 240),
  bufferAfterMinutes: intField(0, 240),
  minNoticeHours: intField(0, 720),
  maxDaysAhead: intField(1, 365),
  slotIntervalMinutes: intField(5, 480),
  dailyLimit: z.preprocess((v) => (v === "" ? null : toNumber(v)), z.number().int().min(1).max(100).nullable().optional()),
  timezone: z.string().trim().min(3).max(60),
  modality: z.enum(["ONLINE", "IN_PERSON"]),
  location: z.string().trim().max(300).optional().nullable(),
  createMeet: z.boolean(),
  eventTitleTemplate: z.string().trim().min(2).max(160),
  active: z.boolean(),
  exceptions: z.array(z.object({ kind: z.enum(["BLOCK", "OVERRIDE"]), onDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), startTime: hhmm.nullable().optional(), endTime: hhmm.nullable().optional(), note: z.string().max(120).nullable().optional() })).max(200),
});
export type BookingTypeInput = z.input<typeof typeSchema>;

function validTimezone(tz: string): boolean { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }

export async function saveBookingTypeAction(input: unknown): Promise<AdminActionResult> {
  return guardAction("salvar tipo de agendamento", () => saveBookingType(input));
}

async function saveBookingType(input: unknown): Promise<AdminActionResult> {
  const { profile } = await getTenantContext();
  if (!can(profile.role, "booking.manage")) return { status: "error", message: "Apenas administradores configuram tipos de agendamento." };
  const parsed = typeSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: schedulingErrorMessage(parsed.error) };
  const v = parsed.data;
  if (!validTimezone(v.timezone)) return { status: "error", message: "Fuso horário inválido." };
  for (const ranges of Object.values(v.weeklyHours)) for (const [a, b] of ranges) if (a >= b) return { status: "error", message: "Em cada intervalo de atendimento o início deve ser anterior ao fim." };
  for (const e of v.exceptions) if (e.kind === "OVERRIDE" && (!e.startTime || !e.endTime)) return { status: "error", message: "Exceção com horário próprio precisa de início e fim." };
  if (v.modality === "IN_PERSON" && !v.location) return { status: "error", message: "Informe o local da reunião presencial." };

  const supabase = (await createClient()) as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: { code?: string; message: string } | null }> };
  const { error } = await supabase.rpc("upsert_booking_type", {
    p_id: v.id,
    p_data: {
      slug: v.slug, name: v.name, description: v.description ?? "", owner_profile_id: v.ownerProfileId, duration_minutes: v.durationMinutes,
      weekly_hours: v.weeklyHours, buffer_before_minutes: v.bufferBeforeMinutes, buffer_after_minutes: v.bufferAfterMinutes,
      min_notice_hours: v.minNoticeHours, max_days_ahead: v.maxDaysAhead, slot_interval_minutes: v.slotIntervalMinutes,
      daily_limit: v.dailyLimit ?? "", timezone: v.timezone, modality: v.modality, location: v.location ?? "", create_meet: v.createMeet,
      event_title_template: v.eventTitleTemplate, active: v.active,
    },
    p_exceptions: v.exceptions.map((e) => ({ kind: e.kind, on_date: e.onDate, start_time: e.startTime ?? "", end_time: e.endTime ?? "", note: e.note ?? "" })),
  });
  if (error) {
    if (error.code === "23505") return { status: "error", message: "Já existe um tipo de agendamento com esse endereço." };
    if (error.message === "QARVON_INVALID_OWNER") return { status: "error", message: "Responsável inválido." };
    const diag = newDiagnosticId();
    console.error(`[action:salvar tipo de agendamento] banco recusou diag=${diag} code=${error.code ?? "?"} ${String(error.message ?? "").slice(0, 160)}`);
    return { status: "error", message: `Não foi possível salvar o tipo de agendamento (o banco recusou a operação). Código de diagnóstico: ${diag}.` };
  }
  if (v.publicHostName !== undefined) {
    const host = await supabase.rpc("set_booking_type_host_name", { p_slug: v.slug, p_name: v.publicHostName ?? "" });
    if (host.error) return { status: "error", message: "Tipo salvo, mas o nome público não foi gravado (verifique se a migration mais recente foi aplicada)." };
  }
  revalidatePath("/agenda/tipos");
  return { status: "success" };
}

export async function retryBookingSyncAction(bookingId: string): Promise<AdminActionResult> {
  const { profile } = await getTenantContext();
  if (!can(profile.role, "booking.view") || !z.string().uuid().safeParse(bookingId).success) return { status: "error", message: "Sem permissão." };
  // a leitura passa pela RLS do usuário: só reservas da própria organização são visíveis
  const supabase = (await createClient()) as unknown as { from(t: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data } = await supabase.from("public_bookings").select("id").eq("id", bookingId).maybeSingle();
  if (!data) return { status: "error", message: "Reserva não encontrada." };
  const outcome = await syncBooking(bookingId); // idempotente: reaproveita o evento já criado
  revalidatePath("/agenda/agendamentos");
  return outcome.status === "SYNCED" ? { status: "success", message: "Sincronizado com o Google Calendar." } : { status: "error", message: `Ainda não sincronizou: ${outcome.error ?? "erro desconhecido"}` };
}

/** Diagnóstico: o Google do responsável responde à consulta de disponibilidade? Não expõe tokens nem eventos. */
export async function checkGoogleForTypeAction(typeId: string): Promise<AdminActionResult> {
  const { profile } = await getTenantContext();
  if (!can(profile.role, "booking.manage") || !z.string().uuid().safeParse(typeId).success) return { status: "error", message: "Sem permissão." };
  const supabase = (await createClient()) as unknown as { from(t: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: t } = await supabase.from("booking_types").select("owner_profile_id").eq("id", typeId).maybeSingle();
  if (!t) return { status: "error", message: "Tipo não encontrado." };
  const admin = createAdminClient() as unknown as { from(t: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: conn } = await admin.from("google_calendar_connections").select("calendar_id, revoked_at").eq("profile_id", t.owner_profile_id).maybeSingle();
  if (!conn) return { status: "error", message: "O responsável não conectou o Google Calendar: convites não serão enviados." };
  if (conn.revoked_at) return { status: "error", message: "A conexão do Google do responsável foi revogada. Reconecte em Configurações → Agenda." };
  try {
    const token = await getValidGoogleAccessToken(t.owner_profile_id);
    const now = new Date();
    await getGoogleFreeBusy(token, conn.calendar_id, now.toISOString(), new Date(now.getTime() + 3_600_000).toISOString());
    return { status: "success", message: "Google Calendar respondeu à consulta de disponibilidade." };
  } catch (e) {
    const text = e instanceof Error ? e.message : "";
    const hint = /403|insufficient|scope/i.test(text) ? " Permissão insuficiente: reconecte o Google (ver docs/stabilization-2027/14-agendamento-nativo.md)." : "";
    return { status: "error", message: `A consulta ao Google falhou.${hint}` };
  }
}
