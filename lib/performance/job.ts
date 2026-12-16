// Etapa do job meta-marketing-sync, depois da sincronização: avalia → alertas → relatório diário.
import { createAdminClient } from "@/lib/supabase/admin";
import { message, portfolio } from "@/lib/ad-budget/engine";
import { loadPositions } from "@/lib/ad-budget/load";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { alertsFor, evaluate, yesterdayFor } from "@/lib/performance/engine";
import { loadInput, loadSettings, type Db } from "@/lib/performance/load";
import { latestRevision, localTime, reportStatus, saveReport, shouldGenerate } from "@/lib/performance/report";

export const ALERT_TYPES = ["PERFORMANCE_CRITICAL", "SPEND_WITHOUT_RESULT"];

export async function runPerformanceForAllOrganizations(now: Date = new Date()): Promise<Array<{ organizationId: string; errorCode: string | null }>> {
  const db = createAdminClient() as Db;
  const { data: organizations, error } = await db.from("organizations").select("id, timezone");
  if (error) throw new Error("Falha ao consultar organizações para performance.");
  const results = [];
  for (const org of organizations as Array<{ id: string; timezone: string | null }>) {
    try {
      await runOrganization(db, org.id, org.timezone ?? DEFAULT_TIMEZONE, now);
      results.push({ organizationId: org.id, errorCode: null });
    } catch (e) {
      console.error(`performance: falha na organização ${org.id}`, e);
      results.push({ organizationId: org.id, errorCode: "PERFORMANCE_FAILED" });
    }
  }
  return results;
}

// contas que precisam de recarga ou de informação; indisponibilidade não impede o relatório
async function budgetLines(db: Db, organizationId: string, now: Date) {
  try {
    const { under3, unreliable } = portfolio(await loadPositions(db, organizationId, now));
    return [
      ...under3.map((p) => ({ clientName: p.clientName, accountName: p.accountName, message: message(p) })),
      ...unreliable.map((p) => ({ clientName: p.clientName, accountName: p.accountName, message: `${p.clientName} · ${p.accountName}: sem saldo confiável. ${p.stale ? "Sincronização desatualizada." : p.note ?? ""}` })),
    ];
  } catch (error) {
    console.error("performance: falha ao consultar verba para o relatório", error);
    return undefined;
  }
}

export async function runOrganization(db: Db, organizationId: string, timezone: string, now: Date): Promise<void> {
  const settings = await loadSettings(db, organizationId);
  const input = await loadInput(db, organizationId, now);
  if (input.accounts.length === 0) return;
  const evaluation = evaluate(input, settings, now);

  for (const clientId of new Set(input.accounts.map((a) => a.clientId))) {
    const alerts = alertsFor(evaluation.groups.filter((g) => g.clientId === clientId));
    // com dado desatualizado, o estado anterior dos alertas permanece
    const fresh = evaluation.accounts.filter((a) => a.clientId === clientId).every((a) => a.fresh);
    const { error } = await db.rpc("record_meta_marketing_alerts_system", { p_organization_id: organizationId, p_client_id: clientId, p_alerts: alerts, p_resolve_types: fresh ? ALERT_TYPES : [] });
    if (error) throw new Error("Falha ao gravar alertas de performance.");
  }

  const date = yesterdayFor(timezone, now);
  const latest = await latestRevision(db, organizationId, date);
  if (shouldGenerate(latest, reportStatus(evaluation), localTime(timezone, now), settings.reportTime)) {
    await saveReport(db, organizationId, date, evaluation, (latest?.revision ?? 0) + 1, false, await budgetLines(db, organizationId, now));
  }
}
