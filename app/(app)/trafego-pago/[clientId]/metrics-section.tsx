import { Card } from "@/components/ui/card";
import { formatBRCurrency, formatBRNumber, formatBRPercent, percentChange } from "@/lib/meta-marketing/reports";
import type { AggregatedMetrics, DerivedMetrics, Metric } from "@/lib/meta-marketing/types";

interface MetricsSectionProps {
  currency: string;
  current: AggregatedMetrics;
  currentDerived: DerivedMetrics;
  previous: AggregatedMetrics;
  previousDerived: DerivedMetrics;
  lastSyncedAt: string | null;
}

interface IndicatorSpec {
  key: string;
  label: string;
  current: Metric;
  previous: Metric;
  format: (value: number) => string;
}

// Ausência (métrica indisponível) nunca aparece como "0" — sempre "—"
// (docs/specs/03-meta-marketing.md §3). ctr vem de computeDerivedMetrics
// como razão (0-1) — multiplicamos por 100 só aqui, na borda de exibição.
function formatValue(value: Metric, format: (value: number) => string): string {
  return value === null ? "—" : format(value);
}

function IndicatorCard({ label, current, previous, format }: Omit<IndicatorSpec, "key">) {
  const change = percentChange(current, previous);
  return (
    <div className="rounded-md border border-border-subtle p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{formatValue(current, format)}</p>
      {change !== null && (
        <p className={`text-xs ${change >= 0 ? "text-success" : "text-danger"}`}>
          {change >= 0 ? "+" : ""}
          {formatBRNumber(Math.round(change * 10) / 10)}% vs. período anterior
        </p>
      )}
    </div>
  );
}

// Indicadores principais do dashboard individual (docs/specs/03-meta-marketing.md
// §6) — conjunto fixo (não depende do modelo de relatório escolhido pelo
// cliente, que é só para o texto semanal em reports-section.tsx).
export function MetricsSection({ currency, current, currentDerived, previous, previousDerived, lastSyncedAt }: MetricsSectionProps) {
  const currencyFmt = (value: number) => formatBRCurrency(value, currency);
  const ratioFmt = (value: number) => `${formatBRNumber(Math.round(value * 100) / 100)}x`;
  // ctr vem de computeDerivedMetrics como razão (0,0235); formatBRPercent
  // espera o valor já em pontos percentuais (2,35) — mesma convenção de
  // lib/meta-marketing/reports.ts.
  const percentFmt = (value: number) => formatBRPercent(value * 100);

  const indicators: IndicatorSpec[] = [
    { key: "spend", label: "Investimento", current: current.spend, previous: previous.spend, format: currencyFmt },
    { key: "leads", label: "Leads", current: current.leads, previous: previous.leads, format: formatBRNumber },
    { key: "conversationsStarted", label: "Conversas iniciadas", current: current.conversationsStarted, previous: previous.conversationsStarted, format: formatBRNumber },
    { key: "purchases", label: "Compras", current: current.purchases, previous: previous.purchases, format: formatBRNumber },
    { key: "conversionValue", label: "Valor de conversão", current: current.conversionValue, previous: previous.conversionValue, format: currencyFmt },
    { key: "cpl", label: "Custo por lead", current: currentDerived.cpl, previous: previousDerived.cpl, format: currencyFmt },
    { key: "cpa", label: "Custo por resultado", current: currentDerived.cpa, previous: previousDerived.cpa, format: currencyFmt },
    { key: "roas", label: "ROAS", current: currentDerived.roas, previous: previousDerived.roas, format: ratioFmt },
    { key: "impressions", label: "Impressões", current: current.impressions, previous: previous.impressions, format: formatBRNumber },
    { key: "clicks", label: "Cliques", current: current.clicks, previous: previous.clicks, format: formatBRNumber },
    { key: "ctr", label: "CTR", current: currentDerived.ctr, previous: previousDerived.ctr, format: percentFmt },
    { key: "cpm", label: "CPM", current: currentDerived.cpm, previous: previousDerived.cpm, format: currencyFmt },
  ];

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Indicadores do período</h2>
        <p className="text-xs text-foreground-muted">
          Última sincronização: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString("pt-BR") : "Nunca"}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {indicators.map(({ key, ...indicator }) => (
          <IndicatorCard key={key} {...indicator} />
        ))}
      </div>
    </Card>
  );
}
