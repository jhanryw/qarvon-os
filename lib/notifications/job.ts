// Última etapa do job: alertas/eventos/relatório existentes → notificação por pessoa → envio push.
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { all, chunks, type Db } from "@/lib/performance/load";
import { localTime, type ReportData } from "@/lib/performance/report";
import { handledByEngine, loadConfig, runIntelligence, INTELLIGENCE_RECIPIENT_ROLES, type IntelligenceConfig } from "@/lib/intelligence/run";
import { defaultPreferences, fromAlert, fromBudgetEvent, fromReport, isPushEndpoint, isQuiet, payload, wantsPush, type Candidate, type Preferences } from "@/lib/notifications/engine";
import { sendPush, vapidConfig } from "@/lib/notifications/push";

const RECENT_HOURS = 24;
const MAX_ATTEMPTS = 5;
const RETRY_AFTER_MINUTES = [0, 1, 5, 15, 60]; // espera entre tentativas de uma mesma entrega
const STALE_CLAIM_MINUTES = 10;
export const RECIPIENT_ROLES = ["ADMIN", "SALES"];

/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts */
const check = <T,>({ data, error }: { data: T; error: unknown }, what: string): T => {
  if (error) throw new Error(`notificações: falha em ${what}`);
  return data;
};
export const toPreferences = (r: any, role?: string): Preferences => r ? {
  summary: r.summary, performance: r.performance, budget: r.budget, sync: r.sync, leads: r.leads ?? true, bookings: r.bookings ?? true, leadName: r.lead_name ?? true, hideDetails: r.hide_details, quietStart: r.quiet_start, quietEnd: r.quiet_end,
} : defaultPreferences(role);

async function candidates(db: Db, organizationId: string, timezone: string, now: Date, engine: IntelligenceConfig | null): Promise<Candidate[]> {
  const since = new Date(now.getTime() - RECENT_HOURS * 3_600_000).toISOString();
  const [events, alerts, reports] = await Promise.all([
    all<any>(() => db.from("ad_budget_events").select("id, kind, message, ad_account_id").eq("organization_id", organizationId).neq("kind", "RESOLVED").gte("occurred_at", since).order("id"), "eventos de verba"),
    all<any>(() => db.from("meta_marketing_alerts").select("type, context_key, message, client_id, first_seen_at").eq("organization_id", organizationId).is("resolved_at", null).gte("first_seen_at", since).in("type", ["SYNC_FAILED", "PERFORMANCE_CRITICAL", "SPEND_WITHOUT_RESULT"]).order("id"), "alertas"),
    db.from("performance_reports").select("report_date, data").eq("organization_id", organizationId).eq("reevaluation", false).gte("generated_at", since).order("report_date", { ascending: false }).order("revision", { ascending: false }).limit(1).then((r: any) => check<any[]>(r, "relatório")),
  ]);
  const accounts = events.length ? check<any[]>(await db.from("ad_accounts").select("id, client_id").eq("organization_id", organizationId).in("id", [...new Set(events.map((e) => e.ad_account_id))]), "contas") : [];
  const clientOf = new Map(accounts.map((a) => [a.id, a.client_id]));
  const ids = [...new Set([...accounts.map((a) => a.client_id), ...alerts.map((a) => a.client_id)].filter(Boolean))];
  const names = new Map(ids.length ? check<any[]>(await db.from("clients").select("id, trade_name").eq("organization_id", organizationId).in("id", ids), "clientes").map((c) => [c.id, c.trade_name as string]) : []);

  const list: Candidate[] = [];
  for (const e of events) if (clientOf.get(e.ad_account_id) && !handledByEngine(engine, clientOf.get(e.ad_account_id), "LOW_BALANCE")) list.push(fromBudgetEvent({ id: e.id, kind: e.kind, message: e.message, clientId: clientOf.get(e.ad_account_id), clientName: names.get(clientOf.get(e.ad_account_id)) }));
  for (const a of alerts) {
    if (handledByEngine(engine, a.client_id, a.type)) continue;
    const c = fromAlert({ type: a.type, contextKey: a.context_key, message: a.message, clientId: a.client_id, clientName: names.get(a.client_id), day: dateInTimezone(timezone, new Date(a.first_seen_at)) });
    if (c) list.push(c);
  }
  const report = reports[0];
  if (report && engine?.org.orgSummary !== false) {
    const d = report.data as ReportData;
    list.push(fromReport({ date: report.report_date, monitored: d.summary.monitored, critical: d.summary.counts.CRITICAL, noResult: d.groups.filter((g) => g.spendWithoutResult).length, below: d.summary.counts.BELOW, insufficient: d.summary.counts.INSUFFICIENT + d.summary.counts.STALE, budgetAccounts: d.budget?.length ?? null }));
  }
  return list;
}

/**
 * Idempotente: (pessoa, dedupe_key) é único; só o que é novo entra na fila de envio.
 * `redeliver` (outbox): também recompõe a fila de um aviso já criado, caso o processo tenha caído entre os dois passos —
 * a entrega (aviso, aparelho) é única, então nada é reenviado.
 */
export async function createNotifications(db: Db, organizationId: string, list: Candidate[], profileIds: string[], options: { redeliver?: boolean } = {}): Promise<number> {
  if (!list.length || !profileIds.length) return 0;
  const rows = profileIds.flatMap((profileId) => list.map((c) => ({ organization_id: organizationId, profile_id: profileId, topic: c.topic, severity: c.severity, title: c.title, body: c.body, public_body: c.publicBody ?? null, url: c.url, dedupe_key: c.dedupeKey,
    // colunas da Etapa 1 só quando usadas: o push atual funciona mesmo antes da migration
    ...(c.publicTitle ? { public_title: c.publicTitle } : {}), ...(c.occurrenceId ? { occurrence_id: c.occurrenceId } : {}) })));
  const created = check<any[]>(await db.from("notifications").upsert(rows, { onConflict: "profile_id,dedupe_key", ignoreDuplicates: true }).select("id, profile_id, topic"), "gravação");
  const queued = options.redeliver
    ? check<any[]>(await db.from("notifications").select("id, profile_id, topic").eq("organization_id", organizationId).in("profile_id", profileIds).in("dedupe_key", list.map((c) => c.dedupeKey)), "avisos")
    : created;
  if (!queued.length) return 0;
  const [subs, prefs, roles] = await Promise.all([
    db.from("push_subscriptions").select("id, profile_id").eq("organization_id", organizationId).is("revoked_at", null).in("profile_id", profileIds),
    db.from("notification_preferences").select("*").eq("organization_id", organizationId).in("profile_id", profileIds),
    db.from("profiles").select("id, role").eq("organization_id", organizationId).in("id", profileIds),
  ]);
  const roleOf = new Map(check<any[]>(roles, "perfis").map((p) => [p.id, p.role]));
  const prefOf = new Map(check<any[]>(prefs, "preferências").map((p) => [p.profile_id, toPreferences(p)]));
  const devices = check<any[]>(subs, "aparelhos");
  const deliveries = queued.flatMap((n) => wantsPush(prefOf.get(n.profile_id) ?? defaultPreferences(roleOf.get(n.profile_id)), n.topic)
    ? devices.filter((s) => s.profile_id === n.profile_id).map((s) => ({ notification_id: n.id, subscription_id: s.id })) : []);
  if (deliveries.length) check(await db.from("push_deliveries").upsert(deliveries, { onConflict: "notification_id,subscription_id", ignoreDuplicates: true }), "fila de envio");
  return created.length;
}

export async function dispatch(db: Db, organizationId: string, timezone: string, now: Date, send = sendPush): Promise<void> {
  const config = vapidConfig();
  if (!config) return; // sem chaves configuradas, a central funciona e nada é enviado
  const stale = new Date(now.getTime() - STALE_CLAIM_MINUTES * 60_000).toISOString();
  check(await db.from("push_deliveries").update({ status: "PENDING" }).eq("status", "SENDING").lt("claimed_at", stale), "liberação");

  const profiles = check<any[]>(await db.from("profiles").select("id, role, active").eq("organization_id", organizationId), "perfis");
  const allowed = new Set(profiles.filter((p) => p.active && RECIPIENT_ROLES.includes(p.role)).map((p) => p.id));
  const subs = check<any[]>(await db.from("push_subscriptions").select("id, profile_id, endpoint, p256dh, auth, revoked_at").eq("organization_id", organizationId), "aparelhos");
  const prefs = new Map(check<any[]>(await db.from("notification_preferences").select("*").eq("organization_id", organizationId), "preferências").map((p) => [p.profile_id, toPreferences(p)]));
  const subOf = new Map(subs.map((s) => [s.id, s]));
  const roleOf = new Map(profiles.map((p) => [p.id, p.role]));

  const queue: any[] = [];
  for (const part of chunks(subs.map((s) => s.id))) {
    queue.push(...check<any[]>(await db.from("push_deliveries").select("notification_id, subscription_id, attempts, created_at, claimed_at").eq("status", "PENDING").in("subscription_id", part).order("created_at").limit(500), "fila"));
  }
  const unreadOf = new Map<string, number>();

  for (const item of queue) {
    const where = (q: any) => q.eq("notification_id", item.notification_id).eq("subscription_id", item.subscription_id);
    const finish = async (values: object) => check(await where(db.from("push_deliveries").update(values)), "atualização da entrega");
    if (item.attempts > 0 && item.claimed_at && now.getTime() - new Date(item.claimed_at).getTime() < (RETRY_AFTER_MINUTES[item.attempts] ?? 60) * 60_000) continue;
    const sub = subOf.get(item.subscription_id)!;
    const n = check<any>(await db.from("notifications").select("*").eq("id", item.notification_id).maybeSingle(), "notificação");
    // vale a situação de agora: desativado, papel, aparelho revogado, dono trocado, aviso velho ou já lido
    if (!n || n.profile_id !== sub.profile_id || !allowed.has(n.profile_id) || sub.revoked_at || !isPushEndpoint(sub.endpoint)
      || n.read_at || n.archived_at || (n.occurrence_id && !INTELLIGENCE_RECIPIENT_ROLES.includes(roleOf.get(n.profile_id)))
      || now.getTime() - new Date(item.created_at).getTime() > RECENT_HOURS * 3_600_000) {
      await finish({ status: "SKIPPED" });
      continue;
    }
    const pref = prefs.get(n.profile_id) ?? defaultPreferences(roleOf.get(n.profile_id));
    if (!wantsPush(pref, n.topic)) { await finish({ status: "SKIPPED" }); continue; }
    if (isQuiet(pref, localTime(timezone, now), n.topic, n.severity)) continue; // fica na fila

    // reserva atômica: duas execuções não enviam a mesma entrega
    const claimed = check<any[]>(await where(db.from("push_deliveries").update({ status: "SENDING", claimed_at: now.toISOString(), attempts: item.attempts + 1 })).eq("status", "PENDING").select("attempts"), "reserva");
    if (!claimed.length) continue;
    if (!unreadOf.has(n.profile_id)) {
      const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("profile_id", n.profile_id).is("read_at", null).is("archived_at", null);
      unreadOf.set(n.profile_id, count ?? 0);
    }
    const status = await send(config, sub, payload(n, pref, unreadOf.get(n.profile_id)!), n.severity === "CRITICAL" || n.topic === "LEAD" || n.topic === "BOOKING" || n.topic === "TEST");
    if (status >= 200 && status < 300) {
      await finish({ status: "SENT", sent_at: now.toISOString(), last_error: null });
      check(await db.from("push_subscriptions").update({ last_success_at: now.toISOString() }).eq("id", sub.id), "aparelho");
    } else if (status === 404 || status === 410) {
      sub.revoked_at = now.toISOString();
      check(await db.from("push_subscriptions").update({ revoked_at: sub.revoked_at }).eq("id", sub.id), "revogação");
      await finish({ status: "FAILED", last_error: `HTTP ${status}` });
    } else {
      // nova tentativa na próxima execução
      await finish({ status: item.attempts + 1 >= MAX_ATTEMPTS ? "FAILED" : "PENDING", last_error: status ? `HTTP ${status}` : "rede" });
    }
  }
}

export async function runNotificationsForAllOrganizations(now: Date = new Date()): Promise<Array<{ organizationId: string; errorCode: string | null }>> {
  const db = createAdminClient() as Db;
  const organizations = check<Array<{ id: string; timezone: string | null }>>(await db.from("organizations").select("id, timezone"), "organizações");
  const results = [];
  for (const org of organizations) {
    const timezone = org.timezone ?? DEFAULT_TIMEZONE;
    try {
      const profiles = check<any[]>(await db.from("profiles").select("id").eq("organization_id", org.id).eq("active", true).in("role", RECIPIENT_ROLES), "destinatários");
      await runIntelligence(db, org.id, timezone, now, createNotifications);
      await createNotifications(db, org.id, await candidates(db, org.id, timezone, now, await loadConfig(db, org.id)), profiles.map((p) => p.id));
      await dispatch(db, org.id, timezone, now);
      results.push({ organizationId: org.id, errorCode: null });
    } catch (e) {
      console.error(`notificações: falha na organização ${org.id}`, e);
      results.push({ organizationId: org.id, errorCode: "NOTIFICATION_FAILED" });
    }
  }
  return results;
}
