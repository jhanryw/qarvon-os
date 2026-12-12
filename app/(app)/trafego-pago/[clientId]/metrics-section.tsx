import { Card } from "@/components/ui/card";
import { formatBRCurrency, formatBRNumber, formatBRPercent, percentChange } from "@/lib/meta-marketing/reports";
import {
  conversationCoverageText,
  type ConversationComparison,
  type ConversationConsolidation,
} from "@/lib/meta-marketing/conversations";
import { RESULT_LABEL, type ResultsSummary } from "@/lib/meta-marketing/results";
import type { AggregatedMetrics, DerivedMetrics, Metric } from "@/lib/meta-marketing/types";

interface MetricsSectionProps {
  currency: string;
  current: AggregatedMetrics;
  currentDerived: DerivedMetrics;
  previous: AggregatedMetrics;
  previousDerived: DerivedMetrics;
  lastSyncedAt: string | null;
  conversations: {
    current: ConversationConsolidation;
    previous: ConversationConsolidation;
    comparison: ConversationComparison;
  };
  results: ResultsSummary;
}

interface IndicatorSpec {
  key: string;
  label: string;
  current: Metric;
  previous: Metric;
  format: (value: number) => string;
  // Custos: queda é melhora (sinalização verde invertida).
  lowerIsBetter?: boolean;
  // Variação já calculada (ex.: consolidação ponderada) e observações.
  changeOverride?: number | null;
  notes?: string[];
}

// Ausência (métrica indisponível) nunca aparece como "0" — sempre "—"
// (docs/specs/03-meta-marketing.md §3). ctr vem de computeDerivedMetrics
// como razão (0-1) — multiplicamos por 100 só aqui, na borda de exibição.
function formatValue(value: Metric, format: (value: number) => string): string {
  return value === null ? "—" : format(value);
}

function IndicatorCard({ label, current, previous, format, lowerIsBetter, changeOverride, notes }: Omit<IndicatorSpec, "key">) {
  const change = changeOverride !== undefined ? changeOverride : percentChange(current, previous);
  const good = change !== null && (lowerIsBetter ? change <= 0 : change >= 0);
  return (
    <div className="rounded-md border border-border-subtle p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{formatValue(current, format)}</p>
      {change !== null && (
        <p className={`text-xs ${good ? "text-success" : "text-danger"}`}>
          {change >= 0 ? "+" : ""}
          {formatBRNumber(Math.round(change * 10) / 10)}% vs. período anterior
        </p>
      )}
      {notes?.map((note) => (
        <p key={note} className="text-xs text-foreground-muted">
          {note}
        </p>
      ))}
    </div>
  );
}

// Indicadores principais do dashboard individual (docs/specs/03-meta-marketing.md
// §6) — conjunto fixo (não depende do modelo de relatório escolhido pelo
// cliente, que é só para o texto semanal em reports-section.tsx).
export function MetricsSection({ currency, current, currentDerived, previous, previousDerived, lastSyncedAt, conversations, results }: MetricsSectionProps) {
  const currencyFmt = (value: number) => formatBRCurrency(value, currency);
  const ratioFmt = (value: number) => `${formatBRNumber(Math.round(value * 100) / 100)}x`;
  // ctr vem de computeDerivedMetrics como razão (0,0235); formatBRPercent
  // espera o valor já em pontos percentuais (2,35) — mesma convenção de
  // lib/meta-marketing/reports.ts.
  const percentFmt = (value: number) => formatBRPercent(value * 100);

  const coverage = conversationCoverageText(conversations.current, currencyFmt);
  const partialNotes = coverage ? [coverage] : undefined;

  const indicators: IndicatorSpec[] = [
    { key: "spend", label: "Investimento", current: current.spend, previous: previous.spend, format: currencyFmt },
    { key: "leads", label: "Leads", current: current.leads, previous: previous.leads, format: formatBRNumber },
    {
      key: "conversationsStarted",
      label: "Conversas iniciadas",
      current: conversations.current.withDataCount > 0 ? conversations.current.results : current.conversationsStarted,
      previous: null,
      changeOverride: conversations.comparison.conversationsChange,
      format: formatBRNumber,
      notes: partialNotes,
    },
    {
      key: "cpConversation",
      label: "Custo por conversa",
      current: conversations.current.costPerResult,
      previous: null,
      changeOverride: conversations.comparison.costChange,
      lowerIsBetter: true,
      format: currencyFmt,
      notes: [...(partialNotes ?? []), ...conversations.comparison.notes],
    },
    { key: "purchases", label: "Compras", current: current.purchases, previous: previous.purchases, format: formatBRNumber },
    { key: "conversionValue", label: "Valor de conversão", current: current.conversionValue, previous: previous.conversionValue, format: currencyFmt },
    { key: "cpl", label: "Custo por lead", current: currentDerived.cpl, previous: previousDerived.cpl, format: currencyFmt, lowerIsBetter: true },
    { key: "cpa", label: "CPA (custo por compra)", current: currentDerived.cpa, previous: previousDerived.cpa, format: currencyFmt, lowerIsBetter: true },
    { key: "roas", label: "ROAS", current: currentDerived.roas, previous: previousDerived.roas, format: ratioFmt },
    { key: "impressions", label: "Impressões", current: current.impressions, previous: previous.impressions, format: formatBRNumber },
    { key: "clicks", label: "Cliques", current: current.clicks, previous: previous.clicks, format: formatBRNumber },
    { key: "ctr", label: "CTR", current: currentDerived.ctr, previous: previousDerived.ctr, format: percentFmt },
    { key: "cpm", label: "CPM", current: currentDerived.cpm, previous: previousDerived.cpm, format: currencyFmt, lowerIsBetter: true },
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

      <div className="mt-4 border-t border-border-subtle pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">
          Resultado por meta de desempenho
        </h3>
        {results.groups.length === 0 ? (
          <p className="mt-1 text-xs text-foreground-secondary">
            Nenhum conjunto com meta de desempenho identificada no período.
          </p>
        ) : (
          <ul className="mt-1 space-y-0.5 text-sm text-foreground-secondary">
            {results.groups.map((group) => (
              <li key={group.kind}>
                {RESULT_LABEL[group.kind]}:{" "}
                {group.withDataCount > 0 ? formatBRNumber(group.results) : "indisponível"} · custo{" "}
                {group.costPerResult === null ? "—" : currencyFmt(group.costPerResult)}
                {group.partial && (
                  <span className="text-xs text-foreground-muted">
                    {" "}
                    (dados parciais: {group.withDataCount} de {group.eligibleCount} conjuntos)
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {results.groups.length > 1 && (
          <p className="mt-1 text-xs text-foreground-muted">
            Resultados de naturezas distintas — não há resultado consolidado único.
          </p>
        )}
        {(results.unsupported.count > 0 || results.unknown.count > 0) && (
          <p className="mt-1 text-xs text-foreground-muted">
            {results.unsupported.count > 0 &&
              `${results.unsupported.count} conjunto(s) com meta sem mapeamento suportado (${results.unsupported.goals.join(", ")}; ${currencyFmt(results.unsupported.spend)}). `}
            {results.unknown.count > 0 &&
              `${results.unknown.count} conjunto(s) sem meta sincronizada (${currencyFmt(results.unknown.spend)}) — sincronize a conta.`}
          </p>
        )}
      </div>
    </Card>
  );
}
