import { createAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import {
  dedupeAlerts,
  evaluateBudgetAlerts,
  evaluateSyncFailureAlert,
  type Alert,
  type AlertType,
} from "@/lib/meta-marketing/alerts";
import { computeBudgetSummary } from "@/lib/meta-marketing/budget";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";

// B12 — avaliação automática de alertas, chamada pelo job de sincronização.
// Regra central: um tipo de alerta só é criado OU resolvido quando os dados
// que o sustentam são válidos; caso contrário o estado anterior permanece.
export const DEFAULT_MAX_DATA_AGE_HOURS = 24;
const BUDGET_TYPES: AlertType[] = ["PROJECTION_OVER_BUDGET", "PACE_TOO_FAST", "PACE_TOO_SLOW", "BUDGET_NEAR_EXHAUSTION"];

export interface AccountSyncState {
  lastSyncedAt: string | null;
  // última sincronização FINALIZADA (uma em andamento não conta)
  lastFinished: { status: "SUCCESS" | "FAILED"; error: string | null } | null;
}

export interface BudgetInput {
  accountIds: string[];
  startsAt: string;
  endsAt: string;
  plannedAmount: number;
  extraAdjustments: number;
  consumed: number;
}

export function evaluateClientAlerts(input: {
  clientName: string;
  accounts: Map<string, AccountSyncState>;
  budgets: BudgetInput[];
  today: string;
  now: Date;
  maxDataAgeHours?: number;
}): { alerts: Alert[]; resolveTypes: AlertType[] } {
  const { clientName, accounts, budgets, today, now } = input;
  const maxAge = (input.maxDataAgeHours ?? DEFAULT_MAX_DATA_AGE_HOURS) * 3_600_000;
  const alerts: Alert[] = [];
  const resolveTypes: AlertType[] = [];
  const states = [...accounts.values()];

  for (const state of states) {
    if (!state.lastFinished) continue;
    const alert = evaluateSyncFailureAlert(clientName, state.lastFinished.status, state.lastFinished.error);
    if (alert) alerts.push(alert);
  }
  if (states.every((s) => s.lastFinished?.status === "SUCCESS")) resolveTypes.push("SYNC_FAILED");

  const isFresh = (id: string) => {
    const state = accounts.get(id);
    return (
      state?.lastFinished?.status === "SUCCESS" &&
      state.lastSyncedAt !== null &&
      now.getTime() - new Date(state.lastSyncedAt).getTime() <= maxAge
    );
  };
  // período que ainda não começou não tem o que avaliar
  const current = budgets.filter((b) => b.startsAt <= today);
  if (current.every((b) => b.accountIds.length > 0 && b.accountIds.every(isFresh))) {
    for (const budget of current) {
      alerts.push(...evaluateBudgetAlerts(computeBudgetSummary(budget, budget.consumed, today), clientName));
    }
    resolveTypes.push(...BUDGET_TYPES);
  }

  return { alerts: dedupeAlerts(alerts), resolveTypes };
}

interface Result<T> {
  data: T | null;
  error: { message: string } | null;
}

function unwrap<T>({ data, error }: Result<T>, what: string): T {
  if (error) throw new AppError("DATABASE_ERROR", `Falha ao consultar ${what} para alertas.`, error);
  return data as T;
}

export async function evaluateAlertsForAllOrganizations(
  now: Date = new Date(),
): Promise<Array<{ organizationId: string; processed: number; errorCode: string | null }>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas/RPC fora de types/database.ts
  const db = createAdminClient() as any;
  const organizations = unwrap<Array<{ id: string; timezone: string | null }>>(
    await db.from("organizations").select("id, timezone"),
    "organizações",
  );
  const results = [];
  for (const organization of organizations) {
    try {
      const processed = await evaluateOrganization(db, organization.id, organization.timezone ?? DEFAULT_TIMEZONE, now);
      results.push({ organizationId: organization.id, processed, errorCode: null });
    } catch (error) {
      console.error(`evaluateAlerts: falha na organização ${organization.id}`, error);
      results.push({ organizationId: organization.id, processed: 0, errorCode: "ALERT_EVALUATION_FAILED" });
    }
  }
  return results;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function evaluateOrganization(db: any, organizationId: string, timezone: string, now: Date): Promise<number> {
  const today = dateInTimezone(timezone, now);
  const accounts = unwrap<Array<{ id: string; client_id: string; last_synced_at: string | null }>>(
    await db
      .from("ad_accounts")
      .select("id, client_id, last_synced_at")
      .eq("organization_id", organizationId)
      .not("client_id", "is", null)
      .is("removed_at", null),
    "contas de anúncio",
  );
  const clientIds = [...new Set(accounts.map((a) => a.client_id))];

  for (const clientId of clientIds) {
    const client = unwrap<{ trade_name: string }>(
      await db.from("clients").select("trade_name").eq("organization_id", organizationId).eq("id", clientId).single(),
      "cliente",
    );
    const states = new Map<string, AccountSyncState>();
    for (const account of accounts.filter((a) => a.client_id === clientId)) {
      const last = unwrap<Array<{ status: "SUCCESS" | "FAILED"; error: string | null }>>(
        await db
          .from("sync_log")
          .select("status, error")
          .eq("organization_id", organizationId)
          .eq("ad_account_id", account.id)
          .neq("status", "RUNNING")
          .order("started_at", { ascending: false })
          .limit(1),
        "sincronizações",
      );
      states.set(account.id, { lastSyncedAt: account.last_synced_at, lastFinished: last[0] ?? null });
    }

    const periods = unwrap<
      Array<{ id: string; starts_at: string; ends_at: string; planned_amount: string; extra_adjustments: string }>
    >(
      await db
        .from("budget_periods")
        .select("id, starts_at, ends_at, planned_amount, extra_adjustments")
        .eq("organization_id", organizationId)
        .eq("client_id", clientId)
        .eq("status", "ACTIVE"),
      "períodos de verba",
    );
    const budgets: BudgetInput[] = [];
    for (const period of periods) {
      const links = unwrap<Array<{ ad_account_id: string }>>(
        await db
          .from("budget_period_accounts")
          .select("ad_account_id")
          .eq("organization_id", organizationId)
          .eq("budget_period_id", period.id),
        "contas do período",
      );
      const accountIds = links.map((l) => l.ad_account_id);
      let consumed = 0;
      if (accountIds.length && period.starts_at <= today) {
        const metrics = unwrap<Array<{ spend: number | string }>>(
          await db.rpc("get_aggregated_metrics_for_entities", {
            p_organization_id: organizationId,
            p_entity_type: "AD_ACCOUNT",
            p_entity_ids: accountIds,
            p_since: period.starts_at,
            p_until: today < period.ends_at ? today : period.ends_at,
          }),
          "gasto",
        );
        consumed = metrics.reduce((total, m) => total + Number(m.spend), 0);
      }
      budgets.push({
        accountIds,
        startsAt: period.starts_at,
        endsAt: period.ends_at,
        plannedAmount: Number(period.planned_amount),
        extraAdjustments: Number(period.extra_adjustments),
        consumed,
      });
    }

    const { alerts, resolveTypes } = evaluateClientAlerts({
      clientName: client.trade_name,
      accounts: states,
      budgets,
      today,
      now,
    });
    unwrap(
      await db.rpc("record_meta_marketing_alerts_system", {
        p_organization_id: organizationId,
        p_client_id: clientId,
        p_alerts: alerts.map((a) => ({ type: a.type, context_key: a.contextKey, severity: a.severity, message: a.message })),
        p_resolve_types: resolveTypes,
      }),
      "gravação de alertas",
    );
  }
  return clientIds.length;
}
