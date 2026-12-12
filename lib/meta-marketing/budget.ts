import { costPerResult } from "@/lib/meta-marketing/results";
import type { AggregatedMetrics, DerivedMetrics, Metric } from "@/lib/meta-marketing/types";

// Divisão seguro para indicadores derivados: numerador ou denominador
// ausentes (null) ou denominador zero sempre viram `null` (indefinido),
// nunca `0` — uma taxa "zero" e uma taxa "não calculável" são informações
// diferentes (docs/specs/03-meta-marketing.md §3).
function safeDivide(numerator: Metric, denominator: Metric): Metric {
  if (numerator === null || denominator === null || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}

// Indicadores derivados a partir do numerador/denominador corretos — nunca
// média de taxas pré-calculadas (CLAUDE.md §7, docs/specs/03-meta-marketing.md
// §3). ctr é retornado como razão (cliques/impressões), não multiplicado
// por 100 — formatação de percentual é responsabilidade da UI.
export function computeDerivedMetrics(metrics: AggregatedMetrics): DerivedMetrics {
  return {
    cpm: safeDivide(metrics.spend * 1000, metrics.impressions),
    cpc: safeDivide(metrics.spend, metrics.clicks),
    ctr: safeDivide(metrics.clicks, metrics.impressions),
    cpl: safeDivide(metrics.spend, metrics.leads),
    cpa: safeDivide(metrics.spend, metrics.purchases),
    cpConversation: costPerResult(metrics.spend, metrics.conversationsStarted),
    roas: safeDivide(metrics.conversionValue, metrics.spend),
  };
}

// Soma métricas aditivas de várias linhas diárias em um único agregado de
// período. Regra adotada (docs/DECISIONS.md): se TODAS as linhas têm um
// campo `null` para uma métrica, o agregado permanece `null` (métrica
// nunca disponível no período); havendo ao menos uma linha com valor, as
// linhas `null` restantes são tratadas como "não contribuem" (não como
// zero) — soma parcial é melhor aproximação que descartar o período
// inteiro, mas a ausência total continua explícita. `spend` sempre tem
// default 0 na API/banco, nunca é `null`.
export function sumAggregatedMetrics(rows: AggregatedMetrics[]): AggregatedMetrics {
  function sumMetric(pick: (row: AggregatedMetrics) => Metric): Metric {
    const known = rows.map(pick).filter((value): value is number => value !== null);
    if (known.length === 0) return null;
    return known.reduce((total, value) => total + value, 0);
  }

  return {
    spend: rows.reduce((total, row) => total + row.spend, 0),
    impressions: sumMetric((row) => row.impressions),
    clicks: sumMetric((row) => row.clicks),
    leads: sumMetric((row) => row.leads),
    conversationsStarted: sumMetric((row) => row.conversationsStarted),
    purchases: sumMetric((row) => row.purchases),
    conversionValue: sumMetric((row) => row.conversionValue),
    addToCart: sumMetric((row) => row.addToCart),
  };
}

function daysBetweenInclusive(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00Z`).getTime();
  const end = new Date(`${endIso}T00:00:00Z`).getTime();
  return Math.round((end - start) / 86_400_000) + 1;
}

export interface BudgetPeriodInput {
  startsAt: string;
  endsAt: string;
  plannedAmount: number;
  extraAdjustments: number;
}

export interface BudgetSummary {
  totalBudget: number;
  consumedInvestment: number;
  remainingBudget: number;
  // null quando totalBudget é 0 (percentual indefinido, não "0%").
  percentConsumed: number | null;
  daysTotal: number;
  daysElapsed: number;
  daysRemaining: number;
  // null quando ainda não há nenhum dia decorrido no período.
  dailyAverageSpend: number | null;
  projectedTotalSpend: number | null;
  // null quando o período já terminou (sem dias restantes para distribuir).
  dailyRemainingBudget: number | null;
}

// Investimento consumido é sempre o `spend` já derivado de
// ad_metrics_daily no intervalo do período — esta função nunca recebe nem
// produz uma coluna "investimento" própria (docs/DATABASE.md §"Fase 2",
// evita dupla contabilização). `asOfIso` é parâmetro explícito (não
// `Date.now()` interno) para a função ser pura e testável
// (docs/DECISIONS.md).
export function computeBudgetSummary(
  period: BudgetPeriodInput,
  consumedInvestment: number,
  asOfIso: string,
): BudgetSummary {
  const totalBudget = period.plannedAmount + period.extraAdjustments;
  const remainingBudget = totalBudget - consumedInvestment;
  const percentConsumed = totalBudget === 0 ? null : consumedInvestment / totalBudget;

  const daysTotal = daysBetweenInclusive(period.startsAt, period.endsAt);
  const clampedAsOf =
    asOfIso < period.startsAt ? period.startsAt : asOfIso > period.endsAt ? period.endsAt : asOfIso;
  const daysElapsed =
    asOfIso < period.startsAt ? 0 : daysBetweenInclusive(period.startsAt, clampedAsOf);
  const daysRemaining = Math.max(daysTotal - daysElapsed, 0);

  const dailyAverageSpend = daysElapsed > 0 ? consumedInvestment / daysElapsed : null;
  const projectedTotalSpend = dailyAverageSpend !== null ? dailyAverageSpend * daysTotal : null;
  const dailyRemainingBudget = daysRemaining > 0 ? remainingBudget / daysRemaining : null;

  return {
    totalBudget,
    consumedInvestment,
    remainingBudget,
    percentConsumed,
    daysTotal,
    daysElapsed,
    daysRemaining,
    dailyAverageSpend,
    projectedTotalSpend,
    dailyRemainingBudget,
  };
}
