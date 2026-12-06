import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { getClientById, type Client } from "@/lib/clients/queries";
import { dateInTimezone, addDays } from "@/lib/meta-marketing/dates";
import {
  getAggregatedMetricsForEntities,
  getAggregatedMetricsForEntity,
  listAdAccountIdsForBudgetPeriod,
  listAdAccountsForClient,
  listAdSetsForCampaign,
  listAdsForAdSet,
  listBudgetPeriods,
  listCampaignsForAccount,
  listMetricsForEntity,
  listOptimizationLogsForClient,
  listSyncLogForAccount,
} from "@/lib/meta-marketing/queries";
import { EvolutionChart, type EvolutionChartDailyPoint } from "@/app/(app)/trafego-pago/[clientId]/evolution-chart";
import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";
import { evaluateBudgetAlerts, evaluateSyncFailureAlert, dedupeAlerts, type Alert } from "@/lib/meta-marketing/alerts";
import { recordMetaMarketingAlerts } from "@/lib/meta-marketing/mutations";
import { AppError } from "@/lib/errors";
import { createCorrelationId } from "@/lib/meta-marketing/observability";
import { FiltersBar } from "@/app/(app)/trafego-pago/[clientId]/filters-bar";
import { MetricsSection } from "@/app/(app)/trafego-pago/[clientId]/metrics-section";
import { EntityTables, type CampaignRow, type AdSetRow, type AdRow } from "@/app/(app)/trafego-pago/[clientId]/entity-tables";
import { AlertsBanner } from "@/app/(app)/trafego-pago/[clientId]/alerts-banner";
import { BudgetSection } from "@/app/(app)/trafego-pago/[clientId]/budget-section";
import { ReportsSection } from "@/app/(app)/trafego-pago/[clientId]/reports-section";
import { OptimizationLogSection } from "@/app/(app)/trafego-pago/[clientId]/optimization-log-section";
import { computeBudgetSummary } from "@/lib/meta-marketing/budget";
import type { AggregatedMetrics } from "@/lib/meta-marketing/types";
import { OperationalErrorCard } from "@/components/ui/operational-error-card";

interface ClientTrafficDashboardPageProps {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ accountId?: string; since?: string; until?: string }>;
}

function toChartPoints(rows: Awaited<ReturnType<typeof listMetricsForEntity>>): EvolutionChartDailyPoint[] {
  return rows.map((row) => ({
    date: row.date,
    spend: row.spend,
    impressions: row.impressions,
    clicks: row.clicks,
    conversationsStarted: row.conversations_started,
    leads: row.leads,
    purchases: row.purchases,
  }));
}

function daysBetween(sinceIso: string, untilIso: string): number {
  const since = new Date(`${sinceIso}T00:00:00Z`).getTime();
  const until = new Date(`${untilIso}T00:00:00Z`).getTime();
  return Math.round((until - since) / 86_400_000) + 1;
}

const EMPTY_METRICS: AggregatedMetrics = {
  spend: 0,
  impressions: null,
  clicks: null,
  leads: null,
  conversationsStarted: null,
  purchases: null,
  conversionValue: null,
  addToCart: null,
};

// Dashboard individual por cliente (docs/specs/03-meta-marketing.md §6) —
// evolução do dashboard consolidado (app/(app)/trafego-pago/page.tsx).
// Rota chaveada por cliente (não por conta): um cliente pode ter mais de
// uma conta de anúncio vinculada, e verba/relatórios/alertas são sempre
// por cliente — a conta é só um filtro dentro desta tela.
export default async function ClientTrafficDashboardPage({ params, searchParams }: ClientTrafficDashboardPageProps) {
  const { clientId } = await params;
  const query = await searchParams;

  let client: Client;
  try {
    client = await getClientById(clientId);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const adAccounts = await listAdAccountsForClient(clientId);
  const selectedAccount =
    adAccounts.find((account) => account.id === query.accountId) ?? adAccounts[0] ?? null;

  // "Hoje" no fuso da organização (CLAUDE.md §8), nunca no fuso do
  // servidor — ver lib/meta-marketing/dates.ts. Afeta a janela padrão do
  // filtro e quantos dias de um período de verba já "decorreram".
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const until = query.until ?? today;
  const since = query.since ?? addDays(until, -27);

  const periodDays = Math.max(daysBetween(since, until), 1);
  const previousUntil = addDays(since, -1);
  const previousSince = addDays(previousUntil, -(periodDays - 1));

  let currentMetrics: AggregatedMetrics = EMPTY_METRICS;
  let previousMetrics: AggregatedMetrics = EMPTY_METRICS;
  let campaignRows: CampaignRow[] = [];
  let adSetRows: AdSetRow[] = [];
  let adRows: AdRow[] = [];
  let dailyRows: Awaited<ReturnType<typeof listMetricsForEntity>> = [];
  let previousDailyRows: Awaited<ReturnType<typeof listMetricsForEntity>> = [];
  const syncAlerts: Alert[] = [];
  // Hotfix P0 (digest "3164626847"): uma falha ao carregar métricas (ex.:
  // db-max-rows mal configurado no EasyPanel) não pode mais derrubar a
  // página inteira — isola o erro desta seção, mantendo sidebar, filtros e
  // as demais seções (verba, relatórios, histórico) renderizando
  // normalmente. `metricsError` distingue "falha ao carregar" de "sem
  // dados" (CLAUDE.md/seção 2.3) — nunca tratado como zero silencioso.
  let metricsError: { description: string; correlationId: string } | null = null;

  if (selectedAccount) {
    try {
    [currentMetrics, previousMetrics, dailyRows, previousDailyRows] = await Promise.all([
      getAggregatedMetricsForEntity("AD_ACCOUNT", selectedAccount.id, { since, until }),
      getAggregatedMetricsForEntity("AD_ACCOUNT", selectedAccount.id, { since: previousSince, until: previousUntil }),
      // Uma única entidade (a conta), ≤365 linhas diárias no período —
      // nunca o risco de truncamento do hotfix P0, que é sobre muitas
      // ENTIDADES, não muitos dias (CLAUDE.md §7: nunca aproximar, mas
      // aqui o limite natural do período já garante a correção).
      listMetricsForEntity("AD_ACCOUNT", selectedAccount.id, { since, until }),
      listMetricsForEntity("AD_ACCOUNT", selectedAccount.id, { since: previousSince, until: previousUntil }),
    ]);

    // Antes (auditoria de performance fase 2): uma consulta a
    // ad_metrics_daily POR campanha/conjunto/anúncio (N+1) — mesmo
    // paralelizadas via Promise.all, ainda N round-trips. Agora uma única
    // consulta por nível, com .in(entity_id) para todas as entidades
    // daquele nível (getAggregatedMetricsForEntities).
    const campaigns = await listCampaignsForAccount(selectedAccount.id);
    const campaignMetrics = await getAggregatedMetricsForEntities(
      "CAMPAIGN",
      campaigns.map((c) => c.id),
      { since, until },
    );
    campaignRows = campaigns.map((campaign) => ({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      metrics: campaignMetrics.get(campaign.id) ?? EMPTY_METRICS,
    }));

    const adSetsByCampaign = await Promise.all(campaigns.map((campaign) => listAdSetsForCampaign(campaign.id)));
    const allAdSets = adSetsByCampaign.flat();
    const adSetMetrics = await getAggregatedMetricsForEntities(
      "AD_SET",
      allAdSets.map((adSet) => adSet.id),
      { since, until },
    );
    adSetRows = allAdSets.map((adSet) => ({
      id: adSet.id,
      name: adSet.name,
      status: adSet.status,
      campaignId: adSet.campaign_id,
      metrics: adSetMetrics.get(adSet.id) ?? EMPTY_METRICS,
    }));

    const adsByAdSet = await Promise.all(allAdSets.map((adSet) => listAdsForAdSet(adSet.id)));
    const allAds = adsByAdSet.flat();
    const adMetrics = await getAggregatedMetricsForEntities(
      "AD",
      allAds.map((ad) => ad.id),
      { since, until },
    );
    adRows = allAds.map((ad) => ({
      id: ad.id,
      name: ad.name,
      status: ad.status,
      adSetId: ad.ad_set_id,
      metrics: adMetrics.get(ad.id) ?? EMPTY_METRICS,
    }));

    const recentSyncs = await listSyncLogForAccount(selectedAccount.id, 1);
    const lastSync = recentSyncs[0];
    if (lastSync) {
      const alert = evaluateSyncFailureAlert(client.trade_name, lastSync.status as "RUNNING" | "SUCCESS" | "FAILED", lastSync.error);
      if (alert) syncAlerts.push(alert);
    }
    } catch (error) {
      const correlationId = createCorrelationId();
      console.error(`ClientTrafficDashboardPage: falha ao carregar métricas (correlationId=${correlationId})`, error);
      metricsError = {
        description:
          error instanceof AppError
            ? error.message
            : "Ocorreu uma falha inesperada ao consultar as métricas desta conta.",
        correlationId,
      };
      currentMetrics = EMPTY_METRICS;
      previousMetrics = EMPTY_METRICS;
      campaignRows = [];
      adSetRows = [];
      adRows = [];
      dailyRows = [];
      previousDailyRows = [];
    }
  }

  const currentDerived = computeDerivedMetrics(currentMetrics);
  const previousDerived = computeDerivedMetrics(previousMetrics);

  const budgetPeriods = await listBudgetPeriods({ clientId });
  const activePeriods = budgetPeriods.filter((period) => period.status === "ACTIVE");
  const periodAccountIds = await Promise.all(activePeriods.map((period) => listAdAccountIdsForBudgetPeriod(period.id)));

  // Investimento consumido de um período é sempre a soma do spend de
  // TODAS as contas vinculadas a ele, no próprio intervalo do período
  // (starts_at até hoje, nunca o filtro de data da tela) — nunca o spend
  // só da conta selecionada no filtro, que é um recorte independente
  // (docs/DATABASE.md §"Fase 2", evita subcontar verba de período
  // multi-conta).
  const budgetAlerts: Alert[] = [];
  let budgetSummaries: Awaited<ReturnType<typeof computeBudgetSummaries>> = [];
  let budgetError: { description: string; correlationId: string } | null = null;

  async function computeBudgetSummaries() {
    return Promise.all(
      activePeriods.map(async (period, index) => {
        const accountIds = periodAccountIds[index];
        const elapsedUntil = today < period.ends_at ? today : period.ends_at;
        const accountMetrics = await Promise.all(
          accountIds.map((accountId) =>
            getAggregatedMetricsForEntity("AD_ACCOUNT", accountId, { since: period.starts_at, until: elapsedUntil }),
          ),
        );
        const consumed = accountMetrics.reduce((total, metrics) => total + metrics.spend, 0);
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
        budgetAlerts.push(...evaluateBudgetAlerts(summary, client.trade_name));
        return { period, summary, accountIds };
      }),
    );
  }

  try {
    budgetSummaries = await computeBudgetSummaries();
  } catch (error) {
    const correlationId = createCorrelationId();
    console.error(`ClientTrafficDashboardPage: falha ao carregar verba (correlationId=${correlationId})`, error);
    budgetError = {
      description:
        error instanceof AppError
          ? error.message
          : "Ocorreu uma falha inesperada ao consultar o controle de verba.",
      correlationId,
    };
    budgetSummaries = [];
  }

  const optimizationLogs = await listOptimizationLogsForClient(clientId);
  const alerts = dedupeAlerts([...syncAlerts, ...budgetAlerts]);

  // Persistência/dedup entre execuções (docs/specs/03-meta-marketing.md
  // §8) — nunca bloqueia nem quebra o carregamento da página: o dashboard
  // já está correto com `alerts` calculado acima independente desta
  // escrita ter sucesso.
  try {
    await recordMetaMarketingAlerts(clientId, alerts);
  } catch (error) {
    console.error("ClientTrafficDashboardPage: falha ao persistir alertas", error);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">{client.trade_name}</h1>
        <p className="text-sm text-foreground-secondary">
          Espelho só leitura da Meta Marketing API — gestão de campanhas
          continua no Meta Ads Manager.
        </p>
      </div>

      <AlertsBanner alerts={alerts} />

      {adAccounts.length === 0 ? (
        <Card>
          <p className="text-sm text-foreground-secondary">
            Nenhuma conta de anúncio vinculada a este cliente ainda. Vincule
            uma em Configurações → Integrações → Meta Marketing API.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <FiltersBar
              adAccounts={adAccounts.map((account) => ({ id: account.id, name: account.name }))}
              selectedAccountId={selectedAccount?.id ?? ""}
              since={since}
              until={until}
            />
          </Card>

          {selectedAccount && (
            <>
              {metricsError ? (
                <OperationalErrorCard
                  title="Não foi possível carregar as métricas desta conta agora"
                  description={metricsError.description}
                  correlationId={metricsError.correlationId}
                />
              ) : (
                <>
                  <MetricsSection
                    currency={selectedAccount.currency}
                    current={currentMetrics}
                    currentDerived={currentDerived}
                    previous={previousMetrics}
                    previousDerived={previousDerived}
                    lastSyncedAt={selectedAccount.last_synced_at}
                  />
                  <Card>
                    <EvolutionChart
                      currency={selectedAccount.currency}
                      dailyRows={toChartPoints(dailyRows)}
                      previousDailyRows={toChartPoints(previousDailyRows)}
                    />
                  </Card>
                  <Card>
                    <EntityTables
                      currency={selectedAccount.currency}
                      campaigns={campaignRows}
                      adSets={adSetRows}
                      ads={adRows}
                    />
                  </Card>
                </>
              )}
            </>
          )}
        </>
      )}

      {budgetError ? (
        <OperationalErrorCard
          title="Não foi possível carregar o controle de verba agora"
          description={budgetError.description}
          correlationId={budgetError.correlationId}
        />
      ) : (
        <Card>
          <BudgetSection
            clientId={clientId}
            adAccounts={adAccounts.map((account) => ({ id: account.id, name: account.name, currency: account.currency }))}
            budgetSummaries={budgetSummaries}
            closedPeriods={budgetPeriods.filter((period) => period.status !== "ACTIVE")}
          />
        </Card>
      )}

      {selectedAccount && (
        <Card>
          {metricsError ? (
            // As métricas desta conta falharam ao carregar (metricsError
            // acima) — nunca gerar relatório com currentMetrics/
            // currentDerived vazios, que pareceriam "zero resultados" em
            // vez de "falha de consulta". Geração fica desabilitada até a
            // próxima carga da página ter sucesso.
            <p className="text-sm text-foreground-secondary">
              Geração de relatório indisponível: as métricas desta conta não
              puderam ser carregadas agora. Tente novamente na seção acima
              antes de gerar o relatório.
            </p>
          ) : (
            <ReportsSection
              clientName={client.trade_name}
              currency={selectedAccount.currency}
              current={currentMetrics}
              currentDerived={currentDerived}
              previous={previousMetrics}
              previousDerived={previousDerived}
              periodLabel={`${since} a ${until}`}
            />
          )}
        </Card>
      )}

      <Card>
        <OptimizationLogSection
          clientId={clientId}
          campaigns={campaignRows.map((campaign) => ({ id: campaign.id, name: campaign.name }))}
          logs={optimizationLogs}
        />
      </Card>
    </div>
  );
}
