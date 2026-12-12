import type { AggregatedMetrics, DerivedMetrics, Metric } from "@/lib/meta-marketing/types";

// Texto de relatório semanal determinístico (docs/specs/03-meta-marketing.md
// §7) — sem IA, sem benchmark de mercado genérico. Formatação sempre
// brasileira (número/moeda/percentual), nunca depende do locale do
// processo Node (CLAUDE.md §7 — correção, não a implementação mais fácil).

export type ReportMetricKey = keyof AggregatedMetrics | keyof DerivedMetrics;

// Grupos do briefing (docs/specs/03-meta-marketing.md §7) — cada cliente
// escolhe um modelo e pode reordenar/selecionar métricas dentro dele.
export type ReportTemplateGroup = "MESSAGING" | "ECOMMERCE" | "AWARENESS" | "LEAD_GEN" | "CUSTOM";

export const METRIC_LABELS: Record<ReportMetricKey, string> = {
  spend: "Investimento",
  impressions: "Impressões",
  clicks: "Cliques",
  leads: "Leads",
  conversationsStarted: "Conversas iniciadas",
  purchases: "Compras",
  conversionValue: "Valor de conversão",
  addToCart: "Adições ao carrinho",
  cpm: "CPM",
  cpc: "CPC",
  ctr: "CTR",
  cpl: "Custo por lead",
  cpa: "Custo por resultado",
  cpConversation: "Custo por conversa",
  roas: "ROAS",
};

// Modelos sugeridos por objetivo (docs/specs/03-meta-marketing.md §7) —
// ponto de partida editável pelo cliente, nunca a lista final fechada (o
// briefing permite selecionar/reordenar livremente).
export const DEFAULT_TEMPLATES: Record<ReportTemplateGroup, ReportMetricKey[]> = {
  MESSAGING: ["spend", "conversationsStarted", "cpConversation", "impressions", "clicks"],
  ECOMMERCE: ["spend", "purchases", "conversionValue", "roas", "cpa"],
  AWARENESS: ["spend", "impressions", "cpm", "clicks", "ctr"],
  LEAD_GEN: ["spend", "leads", "cpl", "clicks", "ctr"],
  CUSTOM: [],
};

export interface ReportTemplate {
  group: ReportTemplateGroup;
  metrics: ReportMetricKey[];
}

export type ReportMetricValues = AggregatedMetrics & DerivedMetrics;

const PERCENT_METRICS = new Set<ReportMetricKey>(["ctr"]);
const CURRENCY_METRICS = new Set<ReportMetricKey>(["spend", "conversionValue", "cpc", "cpm", "cpl", "cpa", "cpConversation"]);
const RATIO_METRICS = new Set<ReportMetricKey>(["roas"]);

export function formatBRNumber(value: number): string {
  return new Intl.NumberFormat("pt-BR").format(value);
}

export function formatBRCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
}

export function formatBRPercent(value: number): string {
  // `value` já vem como percentual (ex.: ctr = 2.35 significa 2,35%, não
  // 0.0235) — mesma convenção que a Marketing API usa para `ctr`.
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value)}%`;
}

function formatMetricValue(metric: ReportMetricKey, value: Metric, currency: string): string {
  // Ausência (métrica indisponível) nunca aparece como "0" — sempre "—"
  // (docs/specs/03-meta-marketing.md §3).
  if (value === null) return "—";
  if (CURRENCY_METRICS.has(metric)) return formatBRCurrency(value, currency);
  if (PERCENT_METRICS.has(metric)) return formatBRPercent(value);
  if (RATIO_METRICS.has(metric)) return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value)}x`;
  return formatBRNumber(value);
}

// Variação percentual contra o período anterior — null quando qualquer um
// dos dois lados é null/ausente, ou quando o anterior é zero (divisão
// indefinida, nunca "0%" ou "Infinity%" — mesma regra de
// lib/meta-marketing/budget.ts:safeDivide). Exportada para o dashboard
// individual (docs/specs/03-meta-marketing.md §6) reusar a mesma regra na
// comparação com o período anterior, em vez de duplicá-la.
export function percentChange(current: Metric, previous: Metric): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export interface GenerateWeeklyReportInput {
  clientName: string;
  periodLabel: string;
  currency: string;
  template: ReportTemplate;
  metrics: ReportMetricValues;
  previousMetrics?: ReportMetricValues;
}

// Determinístico: mesma entrada sempre produz o mesmo texto — sem
// aleatoriedade, sem chamada a um modelo de linguagem
// (docs/specs/03-meta-marketing.md §7, "sem IA para gerar o texto").
export function generateWeeklyReportText(input: GenerateWeeklyReportInput): string {
  const lines: string[] = [];
  lines.push(`Relatório semanal — ${input.clientName}`);
  lines.push(`Período: ${input.periodLabel}`);
  lines.push("");

  for (const metric of input.template.metrics) {
    const value = input.metrics[metric];
    const label = METRIC_LABELS[metric];
    const formatted = formatMetricValue(metric, value, input.currency);

    let line = `${label}: ${formatted}`;
    if (input.previousMetrics) {
      const change = percentChange(value, input.previousMetrics[metric]);
      if (change !== null) {
        const sign = change >= 0 ? "+" : "";
        line += ` (${sign}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(change)}% vs. período anterior)`;
      }
    }
    lines.push(line);
  }

  return lines.join("\n");
}
