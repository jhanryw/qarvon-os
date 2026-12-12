import { formatBRCurrency, formatBRNumber, formatBRPercent, METRIC_LABELS } from "@/lib/meta-marketing/reports";
import type { ReportMetricKey, ReportMetricValues } from "@/lib/meta-marketing/reports";
import { compareMetric, type MetricComparison } from "@/lib/meta-marketing/report-builder/compare";

type MetricKind = "CURRENCY" | "COUNT" | "PERCENT" | "RATIO";

const METRIC_KIND: Record<ReportMetricKey, MetricKind> = {
  spend: "CURRENCY",
  conversionValue: "CURRENCY",
  cpm: "CURRENCY",
  cpc: "CURRENCY",
  cpl: "CURRENCY",
  cpa: "CURRENCY",
  cpConversation: "CURRENCY",
  impressions: "COUNT",
  clicks: "COUNT",
  leads: "COUNT",
  conversationsStarted: "COUNT",
  purchases: "COUNT",
  addToCart: "COUNT",
  ctr: "PERCENT",
  roas: "RATIO",
};

// Formata um valor de métrica já na unidade correta — nunca inventa
// aproximação quando o valor é `null` (métrica indisponível para os
// dados existentes, CLAUDE.md §7): mostra "indisponível" em vez de 0 ou
// "-" ambíguo.
export function formatMetricValue(key: ReportMetricKey, value: number | null, currency: string): string {
  // Custo por conversa não calculável (zero conversas, não aplicável ou
  // sem dado) sempre "—", nunca R$ 0,00 nem texto longo.
  if (value === null) return key === "cpConversation" ? "—" : "indisponível";
  const kind = METRIC_KIND[key];
  if (kind === "CURRENCY") return formatBRCurrency(value, currency);
  if (kind === "PERCENT") return formatBRPercent(value * 100);
  if (kind === "RATIO") return `${formatBRNumber(value)}x`;
  return formatBRNumber(value);
}

export function formatComparisonSuffix(comparison: MetricComparison): string {
  if (comparison.percentChange === null) return "";
  const sign = comparison.percentChange > 0 ? "+" : "";
  const arrow = comparison.direction === "GOOD" ? "▲" : comparison.direction === "BAD" ? "▼" : "";
  return ` (${sign}${formatBRPercent(comparison.percentChange)} ${arrow} vs. período anterior)`.replace(" )", ")");
}

export interface MetricLine {
  key: ReportMetricKey;
  label: string;
  text: string;
}

// Monta as linhas de um bloco para um par de valores atual/anterior —
// reaproveitado por todos os blocos (resumo, campanhas, conjuntos,
// ranking) para nunca duplicar a lógica de formatação/comparação
// (CLAUDE.md §9).
export function buildMetricLines(
  metricKeys: ReportMetricKey[],
  current: ReportMetricValues,
  previous: ReportMetricValues | null,
  currency: string,
): MetricLine[] {
  return metricKeys.map((key) => {
    const currentValue = current[key];
    const valueText = formatMetricValue(key, currentValue, currency);
    let suffix = "";
    if (previous) {
      const comparison = compareMetric(key, currentValue, previous[key]);
      suffix = formatComparisonSuffix(comparison);
    }
    return { key, label: METRIC_LABELS[key], text: `${valueText}${suffix}` };
  });
}
