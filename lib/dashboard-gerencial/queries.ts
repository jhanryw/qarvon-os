import { AppError } from "@/lib/errors";
import { getTenantContext } from "@/lib/auth/tenant-context";
import {
  getReceivedRevenue,
  getCompetenceRevenue,
  getCompetenceExpenses,
  getOverdueReceivables,
  getCashBalance,
  getDre,
  getMrr,
  getNonContractMrr,
  getReceivedRecurringRevenue,
  getClientProfitability,
  summarizeRevenueByCategory,
  type PeriodRange,
  type DreResult,
  type ClientProfitability,
  type RevenueByCategory,
} from "@/lib/finance/metrics";
import { getPortfolio } from "@/lib/finance/portfolio-queries";
import type { Portfolio } from "@/lib/finance/portfolio";
import { getCashForecast } from "@/lib/finance/projection-queries";
import { projectHorizons, type HorizonResult } from "@/lib/finance/projection";
import { sumMoney } from "@/lib/finance/calculations";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getCrmDashboardData } from "@/lib/crm-dashboard/queries";
import { getDashboardOverview } from "@/lib/dashboard/queries";
import { listProductionTasks, computeProductionTaskIndicators } from "@/lib/production/queries";
import { getAgendaRangeData } from "@/lib/scheduling/queries";
import { listContractsNeedingAttention, type ContractAttentionItem } from "@/lib/contracts/queries";
import { listClientsOverdueForFollowUp, type OverdueFollowUpClient } from "@/lib/clients/alignments";

// Dashboard gerencial (Fase 8, docs/ROADMAP.md) — agrega indicadores já
// calculados pelos módulos existentes (Financeiro, CRM, Produção, Agenda,
// Contratos, Tráfego pago). Não cria nenhuma consulta paralela às já
// existentes (instrução explícita do usuário): cada indicador aqui é um
// resultado de uma função já usada por sua própria página.

// Identifica QUAL consulta falhou (a mensagem de "Falha ao consultar clientes"
// sozinha não diz se veio de alinhamentos, financeiro, produção etc.).
function tag<T>(source: string, promise: Promise<T>): Promise<T> {
  return promise.catch((error: unknown) => {
    if (error instanceof AppError) {
      throw new AppError(error.code, `${error.message} [fonte: ${source}]`, error.cause, error.correlationId);
    }
    throw error;
  });
}

export interface ManagerialFinancialIndicators {
  mrr: number;
  arr: number;
  nonContractMrr: number;
  recurringTotal: number;
  recurringReceived: number;
  forecast: HorizonResult[];
  portfolio: Portfolio;
  competenceRevenue: number;
  receivedRevenue: number;
  // "Receita contratada futura" não tem definição em docs/METRICS.md —
  // não implementado (CLAUDE.md §7, não aproximar silenciosamente).
  // Aguardando decisão do usuário sobre a metodologia (docs/DECISIONS.md).
  futureContractedRevenueAvailable: false;
  competenceExpenses: number;
  operatingResult: number;
  overdueReceivables: number;
  cashBalance: number;
  clientProfitability: ClientProfitability[];
  revenueByCategory: RevenueByCategory[];
  dre: DreResult;
}

export interface ManagerialCommercialIndicators {
  leadsReceived: number;
  // "Propostas em aberto" não existe como status no schema (pipeline_stage_type
  // só tem OPEN/WON/LOST) — usamos a métrica já definida em docs/METRICS.md
  // §5 ("Propostas" registradas no período selecionado), não um status "aberto"
  // inventado.
  proposalsInPeriod: number;
  dealsCount: number;
  conversionRate: number | null;
  averageTicket: number | null;
  openOpportunitiesValue: number;
  openOpportunitiesCount: number;
}

export interface ManagerialOperationalIndicators {
  activeClientsCount: number;
  overdueTasksCount: number;
  upcomingDeliveriesCount: number;
  upcomingRecordingsCount: number;
  upcomingMeetingsCount: number;
  contractsNeedingAttention: ContractAttentionItem[];
  clientsOverdueForFollowUp: OverdueFollowUpClient[];
  activeTrafficAlertsCount: number;
}

export interface ManagerialDashboardData {
  period: PeriodRange;
  // Seção indisponível = null (nunca zero): uma fonte com falha não derruba o painel inteiro.
  financial: ManagerialFinancialIndicators | null;
  commercial: ManagerialCommercialIndicators | null;
  operational: ManagerialOperationalIndicators | null;
  sectionErrors: Partial<Record<"financial" | "commercial" | "operational", string>>;
}

type Settled<T> = { ok: true; value: T } | { ok: false; message: string };
async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try { return { ok: true, value: await promise }; }
  catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Falha ao consultar." }; }
}

export async function getManagerialDashboard(period: PeriodRange): Promise<ManagerialDashboardData> {
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const sectionErrors: ManagerialDashboardData["sectionErrors"] = {};

  const overviewP = settle(tag("getDashboardOverview", getDashboardOverview()));

  const financialP = settle((async (): Promise<ManagerialFinancialIndicators> => {
    const [receivedRevenue, competenceRevenue, competenceExpenses, overdueReceivables, cashBalance, dre, mrr, nonContractMrr, recurringReceived, cashForecast, portfolio, clientProfitability] = await Promise.all([
      tag("getReceivedRevenue", getReceivedRevenue(period)),
      tag("getCompetenceRevenue", getCompetenceRevenue(period)),
      tag("getCompetenceExpenses", getCompetenceExpenses(period)),
      tag("getOverdueReceivables", getOverdueReceivables(today)),
      tag("getCashBalance", getCashBalance(today)),
      tag("getDre", getDre(period)),
      tag("getMrr", getMrr()),
      tag("getNonContractMrr", getNonContractMrr()),
      tag("getReceivedRecurringRevenue", getReceivedRecurringRevenue(period)),
      tag("getCashForecast", getCashForecast()),
      tag("getPortfolio", getPortfolio()),
      tag("getClientProfitability", getClientProfitability(period)),
    ]);
    return {
      mrr,
      // ARR = MRR × 12 (mesma derivação de getArr, lib/finance/metrics.ts)
      arr: mrr * 12,
      nonContractMrr,
      recurringTotal: sumMoney([mrr, nonContractMrr]),
      recurringReceived,
      portfolio,
      forecast: projectHorizons(cashForecast.events, cashForecast.balance, cashForecast.today).horizons,
      competenceRevenue,
      receivedRevenue,
      futureContractedRevenueAvailable: false,
      competenceExpenses,
      operatingResult: dre.operatingResult,
      overdueReceivables,
      cashBalance,
      clientProfitability,
      revenueByCategory: summarizeRevenueByCategory(dre),
      dre,
    };
  })());

  const commercialP = settle((async (): Promise<ManagerialCommercialIndicators> => {
    const [crm, ov] = await Promise.all([tag("getCrmDashboardData", getCrmDashboardData(period)), overviewP]);
    if (!ov.ok) throw new Error(ov.message);
    const overview = ov.value;
    return {
      leadsReceived: crm.leadsReceived,
      proposalsInPeriod: crm.proposalsCount,
      dealsCount: crm.dealsCount,
      conversionRate: crm.cohortConversionRate,
      averageTicket: crm.averageTicket,
      openOpportunitiesValue: overview.openPipeline.totalEstimatedValue,
      openOpportunitiesCount: overview.openPipeline.count,
    };
  })());

  const operationalP = settle((async (): Promise<ManagerialOperationalIndicators> => {
    const [productionTasks, agenda, contractsNeedingAttention, clientsOverdueForFollowUp, ov] = await Promise.all([
      tag("listProductionTasks", listProductionTasks()),
      tag("getAgendaRangeData", getAgendaRangeData(period.from, period.to)),
      tag("listContractsNeedingAttention", listContractsNeedingAttention()),
      tag("listClientsOverdueForFollowUp", listClientsOverdueForFollowUp()),
      overviewP,
    ]);
    if (!ov.ok) throw new Error(ov.message);
    const overview = ov.value;
    const taskIndicators = computeProductionTaskIndicators(
      productionTasks.map((t) => ({ productionDeadline: t.productionDeadline, isFinalStage: t.isFinalStage })),
      today,
    );
    return {
      activeClientsCount: overview.activeClientsCount,
      overdueTasksCount: taskIndicators.overdue,
      upcomingDeliveriesCount: agenda.productionOverlay.filter((item) => item.kind === "DEADLINE").length,
      upcomingRecordingsCount: agenda.productionOverlay.filter((item) => item.kind === "CAPTURE").length,
      upcomingMeetingsCount: agenda.appointments.filter((a) => a.status !== "CANCELLED").length,
      contractsNeedingAttention,
      clientsOverdueForFollowUp,
      activeTrafficAlertsCount: overview.activeTrafficAlertsCount,
    };
  })());

  const [f, c, o] = await Promise.all([financialP, commercialP, operationalP]);
  if (!f.ok) sectionErrors.financial = f.message;
  if (!c.ok) sectionErrors.commercial = c.message;
  if (!o.ok) sectionErrors.operational = o.message;
  if (!f.ok && !c.ok && !o.ok) throw new AppError("DATABASE_ERROR", f.message);
  return { period, financial: f.ok ? f.value : null, commercial: c.ok ? c.value : null, operational: o.ok ? o.value : null, sectionErrors };
}
