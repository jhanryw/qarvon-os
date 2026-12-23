"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPushEndpoint } from "@/lib/notifications/engine";
import { createNotifications, dispatch } from "@/lib/notifications/job";
import type { Db } from "@/lib/performance/load";
import type { FormState } from "@/lib/performance/actions";

async function context() {
  await requirePermission("traffic.write");
  const { profile, organization, organizationId } = await getTenantContext();
  return { profile, organization, organizationId, db: (await createClient()) as Db };
}
function failed(e: unknown): FormState {
  console.error("notificações:", e instanceof Error ? e.message : (e as { message?: string })?.message);
  return { ok: false, message: "Não foi possível concluir a operação." };
}

export async function updateNotificationAction(form: FormData): Promise<void> {
  const { db, profile } = await context();
  const id = z.uuid().nullable().parse(form.get("id"));
  const what = z.enum(["read", "readAll", "ack", "snooze", "archive"]).parse(form.get("what"));
  const now = new Date().toISOString();
  const values = what === "ack" ? { acknowledged_at: now, read_at: now }
    : what === "snooze" ? { snoozed_until: new Date(Date.now() + 24 * 3_600_000).toISOString() }
    : what === "archive" ? { archived_at: now, read_at: now } : { read_at: now };
  const query = db.from("notifications").update(values).eq("profile_id", profile.id);
  const { error } = await (what === "readAll" ? query.is("read_at", null) : query.eq("id", id));
  if (error) console.error("notificações:", error.message);
  revalidatePath("/", "layout");
}

const subscriptionSchema = z.object({
  endpoint: z.string().max(2000).refine(isPushEndpoint, "Serviço de notificação não reconhecido."),
  p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100), label: z.string().max(80),
});

export async function subscribePushAction(input: unknown): Promise<FormState> {
  try {
    const { db } = await context();
    const s = subscriptionSchema.parse(input);
    const { error } = await db.rpc("register_push_subscription", { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_label: s.label });
    if (error) return failed(error);
  } catch (e) {
    return e instanceof z.ZodError ? { ok: false, message: e.issues[0]?.message } : failed(e);
  }
  revalidatePath("/notificacoes");
  return { ok: true, message: "Notificações ativadas neste aparelho." };
}

/** por id (lista de aparelhos) ou por endpoint (este aparelho, ao sair) */
export async function revokePushAction(target: { id?: string; endpoint?: string }): Promise<void> {
  const { db, profile } = await context();
  if (!target.id && !target.endpoint) return;
  const query = db.from("push_subscriptions").update({ revoked_at: new Date().toISOString() }).eq("profile_id", profile.id);
  const { error } = await (target.id ? query.eq("id", z.uuid().parse(target.id)) : query.eq("endpoint", target.endpoint));
  if (error) console.error("notificações:", error.message);
  revalidatePath("/notificacoes");
}

export async function savePreferencesAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const { db, profile, organizationId } = await context();
    const time = z.string().regex(/^(\d{2}:\d{2}(:\d{2})?)?$/).transform((v) => v || null);
    const flag = (name: string) => form.get(name) === "on";
    const { error } = await db.from("notification_preferences").upsert({
      profile_id: profile.id, organization_id: organizationId, summary: flag("summary"), performance: flag("performance"), budget: flag("budget"), sync: flag("sync"),
      leads: flag("leads"), bookings: flag("bookings"), lead_name: flag("lead_name"),
      hide_details: flag("hide_details"), quiet_start: time.parse(form.get("quiet_start") ?? ""), quiet_end: time.parse(form.get("quiet_end") ?? ""), updated_at: new Date().toISOString(),
    }, { onConflict: "profile_id" });
    if (error) return failed(error);
  } catch (e) {
    return failed(e);
  }
  revalidatePath("/notificacoes");
  return { ok: true, message: "Preferências salvas." };
}

export async function sendTestPushAction(): Promise<FormState> {
  try {
    const { profile, organization, organizationId } = await context();
    const db = createAdminClient() as Db;
    const now = new Date();
    // uma por minuto, por pessoa
    await createNotifications(db, organizationId, [{ topic: "TEST", severity: "INFO", title: "Teste de notificação", body: "Se você recebeu isto, o aparelho está configurado.", publicBody: "Se você recebeu isto, o aparelho está configurado.", url: "/notificacoes", dedupeKey: `test:${now.toISOString().slice(0, 16)}` }], [profile.id]);
    await dispatch(db, organizationId, organization.timezone, now);
  } catch (e) {
    return failed(e);
  }
  revalidatePath("/notificacoes");
  return { ok: true, message: "Teste enviado. Aguarde alguns segundos." };
}
