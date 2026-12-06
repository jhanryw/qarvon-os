"use client";

import { useMemo, useState } from "react";
import { Select } from "@/components/ui/select";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";
import type { AdMetricsDaily } from "@/lib/meta-marketing/types";

type ChartMetricKey = "spend" | "impressions" | "clicks" | "leads" | "purchases";

const CHART_METRIC_LABELS: Record<ChartMetricKey, string> = {
  spend: "Investimento",
  impressions: "Impressões",
  clicks: "Cliques",
  leads: "Leads",
  purchases: "Compras",
};

interface EvolutionChartProps {
  currency: string;
  dailyRows: Pick<AdMetricsDaily, "date" | "spend" | "impressions" | "clicks" | "leads" | "purchases">[];
}

function formatDateLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
}

// Gráfico de evolução diária (briefing §9.7) sem biblioteca externa — SVG
// simples o bastante para não justificar uma dependência nova (CLAUDE.md
// §13: verificar solução existente antes; não existe nenhuma lib de
// gráfico no projeto, e uma série temporal de até 365 pontos não exige
// uma). Dados vêm de listMetricsForEntity (1 entidade, ≤365 linhas — sem
// risco de truncamento, ao contrário da agregação por muitas entidades do
// hotfix P0) — nunca uma consulta nova.
export function EvolutionChart({ currency, dailyRows }: EvolutionChartProps) {
  const [metric, setMetric] = useState<ChartMetricKey>("spend");

  const { points, maxValue } = useMemo(() => {
    const values = dailyRows.map((row) => row[metric] ?? 0);
    const max = Math.max(1, ...values);
    return { points: values, maxValue: max };
  }, [dailyRows, metric]);

  if (dailyRows.length === 0) {
    return <p className="text-sm text-foreground-secondary">Sem dados diários no período selecionado.</p>;
  }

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

  const format = metric === "spend" ? (value: number) => formatBRCurrency(value, currency) : formatBRNumber;
  const latest = points[points.length - 1] ?? 0;
  const first = points[0] ?? 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">Evolução diária</h3>
        <Select
          value={metric}
          onChange={(event) => setMetric(event.target.value as ChartMetricKey)}
          className="w-44"
          aria-label="Métrica do gráfico"
        >
          {Object.entries(CHART_METRIC_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-32 w-full text-accent">
        <path d={path} fill="none" stroke="currentColor" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between text-xs text-foreground-muted">
        <span>
          {formatDateLabel(dailyRows[0].date)}: {format(first)}
        </span>
        <span>
          {formatDateLabel(dailyRows[dailyRows.length - 1].date)}: {format(latest)}
        </span>
      </div>
    </div>
  );
}
