import Link from "next/link";
import ClientTrafficDashboardPage from "@/app/(app)/trafego-pago/[clientId]/page";
import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listClients } from "@/lib/clients/queries";
import { dateInTimezone, addDays } from "@/lib/meta-marketing/dates";
import {
  getAggregatedMetricsForEntities,
  listAdAccountIdsForBudgetPeriod,
  listAdAccounts,
  listAdSetClassificationsForAccounts,
  listBudgetPeriods,
  listDailyMetricsForAccounts,
  listSyncLogForAccount,
} from "@/lib/meta-marketing/queries";
import { computeBudgetSummary } from "@/lib/meta-marketing/budget";
import { evaluateBudgetAlerts, evaluateSyncFailureAlert, dedupeAlerts, type Alert } from "@/lib/meta-marketing/alerts";
import { consolidateConversationsByCurrency } from "@/lib/meta-marketing/conversations";
import { resolveAdSetResult } from "@/lib/meta-marketing/results";
import type { ConversationsByCurrency } from "@/app/(app)/trafego-pago/dashboard-view";
import { AppError } from "@/lib/errors";
import { TrafegoPagoDashboardView } from "@/app/(app)/trafego-pago/dashboard-view";
import { PeriodFilterBar } from "@/app/(app)/trafego-pago/period-filter-bar";
import { AlertsBanner } from "@/app/(app)/trafego-pago/[clientId]/alerts-banner";
import { EvolutionChart, type EvolutionChartDailyPoint } from "@/app/(app)/trafego-pago/[clientId]/evolution-chart";
import type { AdAccount, AggregatedMetrics, BudgetPeriod } from "@/lib/meta-marketing/types";

const EMPTY_RESULT_METRICS = { spend: 0, conversationsStarted: null, leads: null, purchases: null };

interface TrafegoPagoPageProps {
  searchParams: Promise<{ since?: string; until?: string; accountId?: string; clientId?: string }>;
}

// Soma as séries diárias de várias contas em uma só (por data) — nunca
// soma investimento entre contas de moedas diferentes (CLAUDE.md §8):
// quando as contas selecionadas não compartilham a mesma moeda, o
// chamador passa currency=null e o próprio EvolutionChart desabilita as
// métricas monetárias em vez de mostrar um total errado.
function mergeDailySeries(perAccount: Map<string, EvolutionChartDailyPoint[]>): EvolutionChartDailyPoint[] {
  const byDate = new Map<string, EvolutionChartDailyPoint>();
  for (const rows of perAccount.values()) {
    for (const row of rows) {
      const existing = byDate.get(row.date) ?? {
        date: row.date,
        spend: 0,
        impressions: null,
        clicks: null,
        conversationsStarted: null,
        leads: null,
        purchases: null,
      };
      byDate.set(row.date, {
        date: row.date,
        spend: existing.spend + row.spend,
        impressions: (existing.impressions ?? 0) + (row.impressions ?? 0),
        clicks: (existing.clicks ?? 0) + (row.clicks ?? 0),
        conversationsStarted: (existing.conversationsStarted ?? 0) + (row.conversationsStarted ?? 0),
        leads: (existing.leads ?? 0) + (row.leads ?? 0),
        purchases: (existing.purchases ?? 0) + (row.purchases ?? 0),
      });
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function daysBetween(sinceIso: string, untilIso: string): number {
  const since = new Date(`${sinceIso}T00:00:00Z`).getTime();
  const until = new Date(`${untilIso}T00:00:00Z`).getTime();
  return Math.round((until - since) / 86_400_000) + 1;
}

// Dashboard consolidado (docs/specs/03-meta-marketing.md §6, revisado na
// auditoria de UX — docs/UX_AUDIT.md §2): central de acompanhamento de
// desempenho, não uma listagem de contas — indicadores consolidados,
// comparação com período anterior, verba e alertas de todas as contas
// aparecem aqui, e cada linha já é o link direto para o dashboard
// individual (critério de aceitação: resultados de uma conta em até 2
// cliques a partir da sidebar).
export default async function TrafegoPagoPage({ searchParams }: TrafegoPagoPageProps) {
  const query = await searchParams;

  // Painel único: escolher um cliente abre o MESMO painel completo da ficha do cliente.
  if (query.clientId) {
    const { clients } = await listClients({ pageSize: 100 });
    const { clientId, ...rest } = query;
    return (
      <div className="space-y-6">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-foreground-secondary">Cliente
            <select name="clientId" defaultValue={clientId} className="ml-2 rounded-md border border-border bg-surface px-2 py-1 text-sm">
              {clients.map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}
            </select>
          </label>
          <button type="submit" className="rounded-md border border-border px-3 py-1 text-sm">Abrir</button>
          <Link href="/trafego-pago" className="text-sm text-accent hover:underline">← Todas as contas</Link>
        </form>
        <ClientTrafficDashboardPage embedded filterHidden={{ clientId }} params={Promise.resolve({ clientId })} searchParams={Promise.resolve(rest)} />
      </div>
    );
  }

  let adAccounts: AdAccount[] | null = null;
  let budgetPeriods: BudgetPeriod[] | null = null;
  let accountMetrics: Map<string, AggregatedMetrics> | null = null;
  let previousAccountMetrics: Map<string, AggregatedMetrics> | null = null;
  let clientNameByAccountId: Map<string, string> | null = null;
  let budgetSummaries: Awaited<ReturnType<typeof computeOrgBudgetSummaries>> = [];
  let alerts: Alert[] = [];
  let since = "";
  let until = "";
  let chartCurrency: string | null = null;
  let chartDailyRows: EvolutionChartDailyPoint[] = [];
  let previousChartDailyRows: EvolutionChartDailyPoint[] = [];
  let chartAccounts: { id: string; name: string; clientName: string }[] = [];
  const selectedAccountId = query.accountId ?? "";
  let conversationsByCurrency: ConversationsByCurrency[] | null = null;

  try {
    const { organization } = await getTenantContext();
    const today = dateInTimezone(organization.timezone);
    until = query.until ?? today;
    since = query.since ?? addDays(until, -27);
    const periodDays = Math.max(daysBetween(since, until), 1);
    const previousUntil = addDays(since, -1);
    const previousSince = addDays(previousUntil, -(periodDays - 1));

    const [accounts, periods, { clients }] = await Promise.all([
      listAdAccounts(),
      listBudgetPeriods({ status: "ACTIVE" }),
      listClients({ pageSize: 100 }),
    ]);
    adAccounts = accounts;
    budgetPeriods = periods;

    const clientNameById = new Map(clients.map((client) => [client.id, client.trade_name]));
    // Contas ainda sem cliente vinculado (client_id nulo) não entram na
    // tabela principal nem na consulta de métricas — exibidas à parte,
    // de forma discreta (docs/UX_AUDIT.md / briefing §9.4), sem forçar
    // navegação a Configurações para notar que existem.
    const linkedAccounts = accounts.filter(
      (account): account is AdAccount & { client_id: string } => account.client_id !== null,
    );
    clientNameByAccountId = new Map(
      linkedAccounts.map((account) => [account.id, clientNameById.get(account.client_id) ?? "Cliente"]),
    );

    const linkedIds = linkedAccounts.map((account) => account.id);
    // Uma única chamada em lote por período (já protegida contra o
    // truncamento do hotfix P0) em vez de N consultas — mesmo padrão do
    // dashboard por cliente.
    [accountMetrics, previousAccountMetrics] = await Promise.all([
      getAggregatedMetricsForEntities("AD_ACCOUNT", linkedIds, { since, until }),
      getAggregatedMetricsForEntities("AD_ACCOUNT", linkedIds, { since: previousSince, until: previousUntil }),
    ]);

    chartAccounts = linkedAccounts.map((account) => ({
      id: account.id,
      name: account.name,
      clientName: clientNameByAccountId!.get(account.id) ?? "Cliente",
    }));
    const chartScopeAccounts = selectedAccountId
      ? linkedAccounts.filter((account) => account.id === selectedAccountId)
      : linkedAccounts;
    const chartScopeIds = chartScopeAccounts.map((account) => account.id);
    const distinctCurrencies = new Set(chartScopeAccounts.map((account) => account.currency));
    chartCurrency = distinctCurrencies.size === 1 ? [...distinctCurrencies][0] : null;

    // Gráfico consolidado (briefing: evolução diária na página inicial) —
    // uma chamada por conta, nunca um .in(entity_id) com todas as contas
    // de uma vez (mesmo risco multiplicativo do hotfix P0 em escala maior)
    // e nunca carregando métricas de anúncio/conjunto/campanha para isso.
    const [dailyByAccount, previousDailyByAccount] = await Promise.all([
      listDailyMetricsForAccounts(chartScopeIds, { since, until }),
      listDailyMetricsForAccounts(chartScopeIds, { since: previousSince, until: previousUntil }),
    ]);
    const toPoints = (rows: Awaited<ReturnType<typeof listDailyMetricsForAccounts>>) =>
      new Map(
        [...rows.entries()].map(([id, accountRows]) => [
          id,
          accountRows.map((row) => ({
            date: row.date,
            spend: row.spend,
            impressions: row.impressions,
            clicks: row.clicks,
            conversationsStarted: row.conversations_started,
            leads: row.leads,
            purchases: row.purchases,
          })),
        ]),
      );
    chartDailyRows = mergeDailySeries(toPoints(dailyByAccount));
    previousChartDailyRows = mergeDailySeries(toPoints(previousDailyByAccount));

    // Conversas por moeda (nunca um custo único entre moedas): consolida
    // apenas conjuntos cuja meta é conversas, mesma metodologia do
    // dashboard por cliente, respeitando conta/período do filtro. Falha
    // aqui não derruba o restante do dashboard.
    try {
      const classifications = await listAdSetClassificationsForAccounts(chartScopeIds);
      const adSetIds = classifications.map((c) => c.id);
      const [currentAdSetMetrics, previousAdSetMetrics] = await Promise.all([
        getAggregatedMetricsForEntities("AD_SET", adSetIds, { since, until }),
        getAggregatedMetricsForEntities("AD_SET", adSetIds, { since: previousSince, until: previousUntil }),
      ]);
      const currencyByAccount = new Map(chartScopeAccounts.map((account) => [account.id, account.currency]));
      const items = classifications.flatMap((row) => {
        const currency = currencyByAccount.get(row.ad_account_id);
        if (!currency) return [];
        const resolution = resolveAdSetResult({
          optimizationGoal: row.optimization_goal,
          destinationType: row.destination_type,
          promotedCustomEvent: row.promoted_custom_event_type,
          campaignObjective: row.campaign_objective,
        });
        return [
          {
            currency,
            current: { resolution, metrics: currentAdSetMetrics.get(row.id) ?? EMPTY_RESULT_METRICS },
            previous: { resolution, metrics: previousAdSetMetrics.get(row.id) ?? EMPTY_RESULT_METRICS },
          },
        ];
      });
      conversationsByCurrency = consolidateConversationsByCurrency(items);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      conversationsByCurrency = null;
    }

    const activePeriods = periods.filter((period) => period.status === "ACTIVE");
    budgetSummaries = await computeOrgBudgetSummaries(activePeriods, today, clientNameById);
    const budgetAlerts = budgetSummaries.flatMap((entry) => entry.alerts);

    const syncAlerts = (
      await Promise.all(
        linkedAccounts.map(async (account) => {
          const recentSyncs = await listSyncLogForAccount(account.id, 1);
          const lastSync = recentSyncs[0];
          if (!lastSync) return null;
          return evaluateSyncFailureAlert(
            clientNameByAccountId!.get(account.id) ?? "Cliente",
            lastSync.status as "RUNNING" | "SUCCESS" | "FAILED",
            lastSync.error,
          );
        }),
      )
    ).filter((alert): alert is Alert => alert !== null);

    alerts = dedupeAlerts([...syncAlerts, ...budgetAlerts]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Tráfego pago</h1>
        <p className="text-sm text-foreground-secondary">
          Espelho só leitura da Meta Marketing API — gestão de campanhas
          continua no Meta Ads Manager.
        </p>
        <Link href="/trafego-pago/performance" className="text-sm text-accent hover:underline">Relatório diário de performance →</Link>
      </div>

      <AlertsBanner alerts={alerts} />

      {adAccounts === null || budgetPeriods === null || accountMetrics === null || previousAccountMetrics === null || clientNameByAccountId === null ? (
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar os dados de tráfego pago agora. Tente
            novamente em instantes.
          </p>
        </Card>
      ) : (
        <div className="space-y-8">
          <Card>
            <PeriodFilterBar since={since} until={until} accounts={chartAccounts} selectedAccountId={selectedAccountId} />
          </Card>
          <Card>
            <EvolutionChart currency={chartCurrency} dailyRows={chartDailyRows} previousDailyRows={previousChartDailyRows} />
          </Card>
          <TrafegoPagoDashboardView
            linkedAccounts={adAccounts.filter((account) => account.client_id !== null)}
            unlinkedAccounts={adAccounts.filter((account) => account.client_id === null)}
            budgetPeriods={budgetPeriods}
            budgetSummaries={budgetSummaries}
            accountMetrics={accountMetrics}
            previousAccountMetrics={previousAccountMetrics}
            clientNameByAccountId={clientNameByAccountId}
            conversationsByCurrency={conversationsByCurrency}
          />
        </div>
      )}
    </div>
  );
}

// Investimento consumido de um período é sempre a soma do spend de TODAS
// as contas vinculadas a ele (mesma regra do dashboard por cliente,
// docs/DATABASE.md §"Fase 2") — aqui agregado para todos os clientes com
// período ativo, não só o selecionado no filtro.
async function computeOrgBudgetSummaries(
  activePeriods: BudgetPeriod[],
  today: string,
  clientNameById: Map<string, string>,
) {
  return Promise.all(
    activePeriods.map(async (period) => {
      const accountIds = await listAdAccountIdsForBudgetPeriod(period.id);
      const accountMetrics = await getAggregatedMetricsForEntities("AD_ACCOUNT", accountIds, {
        since: period.starts_at,
        until: today < period.ends_at ? today : period.ends_at,
      });
      const consumed = [...accountMetrics.values()].reduce((total, metrics) => total + metrics.spend, 0);
      const summary = computeBudgetSummary(
        {
          startsAt: period.starts_at,
          endsAt: period.ends_at,
          plannedAmount: period.planned_amount,
          extraAdjustments: period.extra_adjustments,
        },
        consumed,
        today,
      );
      const clientName = clientNameById.get(period.client_id) ?? "Cliente";
      return { period, summary, clientName, alerts: evaluateBudgetAlerts(summary, clientName) };
    }),
  );
}
