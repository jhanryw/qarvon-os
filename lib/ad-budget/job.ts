// Etapa do job meta-marketing-sync: posição de verba → alertas → eventos (fila do push).
import { createAdminClient } from "@/lib/supabase/admin";
import { all, type Db } from "@/lib/performance/load";
import { alertFor, eventsFor, type PastEvent } from "@/lib/ad-budget/engine";
import { loadPositions } from "@/lib/ad-budget/load";

export async function runBudgetForOrganization(db: Db, organizationId: string, now: Date): Promise<void> {
  const positions = await loadPositions(db, organizationId, now);
  if (!positions.length) return;

  for (const clientId of new Set(positions.map((p) => p.clientId))) {
    const own = positions.filter((p) => p.clientId === clientId);
    // com dado desatualizado, o estado anterior dos alertas permanece
    const fresh = own.every((p) => !p.stale);
    const { error } = await db.rpc("record_meta_marketing_alerts_system", {
      p_organization_id: organizationId, p_client_id: clientId,
      p_alerts: own.filter((p) => !p.stale).map(alertFor).filter(Boolean), p_resolve_types: fresh ? ["LOW_BALANCE"] : [],
    });
    if (error) throw new Error("Falha ao gravar alertas de verba.");
  }

  for (const p of positions) {
    const past = await all<{ kind: PastEvent["kind"]; dedupe_key: string; occurred_at: string }>(
      () => db.from("ad_budget_events").select("kind, dedupe_key, occurred_at").eq("organization_id", organizationId).eq("ad_account_id", p.accountId).order("occurred_at"), "eventos de verba");
    for (const event of eventsFor(p, past.map((e) => ({ kind: e.kind, dedupeKey: e.dedupe_key, occurredAt: e.occurred_at })), now)) {
      const { error } = await db.from("ad_budget_events").insert({
        organization_id: organizationId, ad_account_id: p.accountId, kind: event.kind, dedupe_key: event.dedupeKey, message: event.message,
        balance: p.available, autonomy_days: p.autonomyDays === null ? null : Math.min(p.autonomyDays, 999999), occurred_at: now.toISOString(),
      });
      if (error && error.code !== "23505") throw new Error("Falha ao gravar evento de verba.");
    }
  }
}

export async function runBudgetForAllOrganizations(now: Date = new Date()): Promise<Array<{ organizationId: string; errorCode: string | null }>> {
  const db = createAdminClient() as Db;
  const { data: organizations, error } = await db.from("organizations").select("id");
  if (error) throw new Error("Falha ao consultar organizações para verba.");
  const results = [];
  for (const org of organizations as Array<{ id: string }>) {
    try {
      await runBudgetForOrganization(db, org.id, now);
      results.push({ organizationId: org.id, errorCode: null });
    } catch (e) {
      console.error(`verba: falha na organização ${org.id}`, e);
      results.push({ organizationId: org.id, errorCode: "BUDGET_FAILED" });
    }
  }
  return results;
}
