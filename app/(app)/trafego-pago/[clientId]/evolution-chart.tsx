"use client";

import { useMemo, useState } from "react";
import { Select } from "@/components/ui/select";
import { formatBRCurrency, formatBRNumber, percentChange } from "@/lib/meta-marketing/reports";

export interface EvolutionChartDailyPoint {
  date: string;
  spend: number;
  impressions: number | null;
  clicks: number | null;
  conversationsStarted: number | null;
  leads: number | null;
  purchases: number | null;
}

type ChartMetricKey = "spend" | "impressions" | "clicks" | "conversationsStarted" | "leads" | "purchases" | "cpl" | "cpPurchase";

const BASE_METRIC_LABELS: Record<Exclude<ChartMetricKey, "cpl" | "cpPurchase">, string> = {
  spend: "Investimento",
  impressions: "Impressões",
  clicks: "Cliques",
  conversationsStarted: "Conversas",
  leads: "Leads",
  purchases: "Compras",
};

// "Custo por resultado" nunca é um único número genérico misturando tipos
// de conversão diferentes (CLAUDE.md §7/§8 — nunca aproximar) — por isso
// dois rótulos separados (por lead, por compra), nunca um "CPR" único.
const MONETARY_METRIC_LABELS: Record<"cpl" | "cpPurchase", string> = {
  cpl: "Custo por lead",
  cpPurchase: "Custo por compra",
};

function formatDateLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
}

function metricValue(row: EvolutionChartDailyPoint, key: ChartMetricKey): number | null {
  if (key === "cpl") return row.leads && row.leads > 0 ? row.spend / row.leads : null;
  if (key === "cpPurchase") return row.purchases && row.purchases > 0 ? row.spend / row.purchases : null;
  return row[key];
}

function sumMetric(rows: EvolutionChartDailyPoint[], key: Exclude<ChartMetricKey, "cpl" | "cpPurchase">): number {
  return rows.reduce((total, row) => total + (row[key] ?? 0), 0);
}

interface EvolutionChartProps {
  // null = conjunto de contas com mais de uma moeda entre si: métricas
  // monetárias (investimento, custo por lead/compra) nunca são somadas
  // entre moedas diferentes (CLAUDE.md §8), então ficam indisponíveis
  // para seleção nesta visão — não aproximadas, não ocultadas em
  // silêncio (a UI explica o motivo).
  currency: string | null;
  dailyRows: EvolutionChartDailyPoint[];
  previousDailyRows?: EvolutionChartDailyPoint[];
}

// Gráfico de evolução diária (briefing §9.7), reaproveitado tanto no
// dashboard individual quanto na landing consolidada — sem biblioteca
// externa (SVG puro: não existe nenhuma lib de gráfico no projeto, e uma
// série de até 365 pontos não justifica adicionar uma, CLAUDE.md §13).
export function EvolutionChart({ currency, dailyRows, previousDailyRows }: EvolutionChartProps) {
  const availableKeys = useMemo(() => {
    const base: ChartMetricKey[] = ["spend", "impressions", "clicks", "conversationsStarted", "leads", "purchases", "cpl", "cpPurchase"];
    return currency === null ? base.filter((key) => key !== "spend" && key !== "cpl" && key !== "cpPurchase") : base;
  }, [currency]);

  const [metric, setMetric] = useState<ChartMetricKey>(availableKeys[0] ?? "impressions");
  const activeMetric = availableKeys.includes(metric) ? metric : availableKeys[0];

  const points = useMemo(() => dailyRows.map((row) => metricValue(row, activeMetric) ?? 0), [dailyRows, activeMetric]);
  const maxValue = Math.max(1, ...points);

  if (dailyRows.length === 0) {
    return <p className="text-sm text-foreground-secondary">Sem dados diários no período selecionado.</p>;
  }

  const isMonetary = activeMetric === "spend" || activeMetric === "cpl" || activeMetric === "cpPurchase";
  const format = isMonetary && currency ? (value: number) => formatBRCurrency(value, currency) : formatBRNumber;

  const width = 100;
  const height = 32;
  const stepX = points.length > 1 ? width / (points.length - 1) : 0;
  const path = points
    .map((value, index) => {
      const x = index * stepX;
      const y = height - (value / maxValue) * height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  const latest = points[points.length - 1] ?? 0;
  const first = points[0] ?? 0;

  // Comparação com período anterior (briefing): soma do total do período
  // atual vs. anterior para a métrica selecionada — só para as métricas de
  // base (soma direta); cpl/cpPurchase são derivadas, comparadas via
  // spend/leads e spend/purchases totais do período inteiro.
  let periodChange: number | null = null;
  if (previousDailyRows && previousDailyRows.length > 0) {
    if (activeMetric === "cpl" || activeMetric === "cpPurchase") {
      const totalLeadsOrPurchases = sumMetric(dailyRows, activeMetric === "cpl" ? "leads" : "purchases");
      const prevLeadsOrPurchases = sumMetric(previousDailyRows, activeMetric === "cpl" ? "leads" : "purchases");
      const currentTotal = totalLeadsOrPurchases > 0 ? sumMetric(dailyRows, "spend") / totalLeadsOrPurchases : null;
      const previousTotal = prevLeadsOrPurchases > 0 ? sumMetric(previousDailyRows, "spend") / prevLeadsOrPurchases : null;
      periodChange = percentChange(currentTotal, previousTotal);
    } else {
      periodChange = percentChange(sumMetric(dailyRows, activeMetric), sumMetric(previousDailyRows, activeMetric));
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">Evolução diária</h3>
        <Select
          value={activeMetric}
          onChange={(event) => setMetric(event.target.value as ChartMetricKey)}
          className="w-48"
          aria-label="Métrica do gráfico"
        >
          {availableKeys.map((key) => (
            <option key={key} value={key}>
              {key === "cpl" || key === "cpPurchase" ? MONETARY_METRIC_LABELS[key] : BASE_METRIC_LABELS[key]}
            </option>
          ))}
        </Select>
      </div>
      {currency === null && (
        <p className="mb-2 text-xs text-foreground-muted">
          Investimento e custo por resultado indisponíveis aqui: as contas selecionadas usam moedas diferentes
          entre si — nunca somadas (filtre por uma conta específica para ver essas métricas).
        </p>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-32 w-full text-accent">
        <path d={path} fill="none" stroke="currentColor" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex items-center justify-between text-xs text-foreground-muted">
        <span>
          {formatDateLabel(dailyRows[0].date)}: {format(first)}
        </span>
        {periodChange !== null && (
          <span className={periodChange >= 0 ? "text-success" : "text-danger"}>
            {periodChange >= 0 ? "+" : ""}
            {formatBRNumber(Math.round(periodChange * 10) / 10)}% vs. período anterior
          </span>
        )}
        <span>
          {formatDateLabel(dailyRows[dailyRows.length - 1].date)}: {format(latest)}
        </span>
      </div>
    </div>
  );
}
