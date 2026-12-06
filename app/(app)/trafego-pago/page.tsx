import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listClients } from "@/lib/clients/queries";
import { dateInTimezone, addDays } from "@/lib/meta-marketing/dates";
import {
  getAggregatedMetricsForEntities,
  listAdAccountIdsForBudgetPeriod,
  listAdAccounts,
  listBudgetPeriods,
  listSyncLogForAccount,
} from "@/lib/meta-marketing/queries";
import { computeBudgetSummary } from "@/lib/meta-marketing/budget";
import { evaluateBudgetAlerts, evaluateSyncFailureAlert, dedupeAlerts, type Alert } from "@/lib/meta-marketing/alerts";
import { AppError } from "@/lib/errors";
import { TrafegoPagoDashboardView } from "@/app/(app)/trafego-pago/dashboard-view";
import { PeriodFilterBar } from "@/app/(app)/trafego-pago/period-filter-bar";
import { AlertsBanner } from "@/app/(app)/trafego-pago/[clientId]/alerts-banner";
import type { AdAccount, AggregatedMetrics, BudgetPeriod } from "@/lib/meta-marketing/types";

interface TrafegoPagoPageProps {
  searchParams: Promise<{ since?: string; until?: string }>;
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

  let adAccounts: AdAccount[] | null = null;
  let budgetPeriods: BudgetPeriod[] | null = null;
  let accountMetrics: Map<string, AggregatedMetrics> | null = null;
  let previousAccountMetrics: Map<string, AggregatedMetrics> | null = null;
  let clientNameByAccountId: Map<string, string> | null = null;
  let budgetSummaries: Awaited<ReturnType<typeof computeOrgBudgetSummaries>> = [];
  let alerts: Alert[] = [];
  let since = "";
  let until = "";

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
            <PeriodFilterBar since={since} until={until} />
          </Card>
          <TrafegoPagoDashboardView
            linkedAccounts={adAccounts.filter((account) => account.client_id !== null)}
            unlinkedAccounts={adAccounts.filter((account) => account.client_id === null)}
            budgetPeriods={budgetPeriods}
            budgetSummaries={budgetSummaries}
            accountMetrics={accountMetrics}
            previousAccountMetrics={previousAccountMetrics}
            clientNameByAccountId={clientNameByAccountId}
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
