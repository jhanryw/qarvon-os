import { percentChange } from "@/lib/meta-marketing/reports";
import type { ReportMetricKey } from "@/lib/meta-marketing/reports";

export type VariationDirection = "GOOD" | "BAD" | "NEUTRAL";

// Nunca classificar todo aumento percentual como positivo (requisito
// explícito da ETAPA 4 §6) — um aumento de custo por resultado é uma
// piora, não uma melhora. Métricas de custo (cost-per-*) são as únicas
// "menor é melhor"; volume/eficiência (impressões, cliques, conversas,
// leads, compras, CTR, ROAS) são "maior é melhor"; investimento e valor
// de conversão são neutros (apenas informativos, sem juízo automático —
// gastar mais não é por si só bom ou mau).
const DIRECTION_BY_METRIC: Partial<Record<ReportMetricKey, "HIGHER_IS_BETTER" | "LOWER_IS_BETTER">> = {
  impressions: "HIGHER_IS_BETTER",
  clicks: "HIGHER_IS_BETTER",
  leads: "HIGHER_IS_BETTER",
  conversationsStarted: "HIGHER_IS_BETTER",
  purchases: "HIGHER_IS_BETTER",
  addToCart: "HIGHER_IS_BETTER",
  ctr: "HIGHER_IS_BETTER",
  roas: "HIGHER_IS_BETTER",
  cpm: "LOWER_IS_BETTER",
  cpc: "LOWER_IS_BETTER",
  cpl: "LOWER_IS_BETTER",
  cpa: "LOWER_IS_BETTER",
  cpConversation: "LOWER_IS_BETTER",
};

export interface MetricComparison {
  current: number | null;
  previous: number | null;
  absoluteChange: number | null;
  percentChange: number | null;
  direction: VariationDirection;
}

export function compareMetric(
  metricKey: ReportMetricKey,
  current: number | null,
  previous: number | null,
): MetricComparison {
  const absoluteChange = current === null || previous === null ? null : current - previous;
  const pct = percentChange(current, previous);

  let direction: VariationDirection = "NEUTRAL";
  const rule = DIRECTION_BY_METRIC[metricKey];
  if (rule && pct !== null && pct !== 0) {
    const increased = pct > 0;
    direction = (rule === "HIGHER_IS_BETTER") === increased ? "GOOD" : "BAD";
  }

  return { current, previous, absoluteChange, percentChange: pct, direction };
}
