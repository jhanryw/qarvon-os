import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";
import type { AggregatedMetrics, Metric } from "@/lib/meta-marketing/types";

export interface EntityRow {
  id: string;
  name: string;
  status: string;
  metrics: AggregatedMetrics;
}
export type CampaignRow = EntityRow;
export type AdSetRow = EntityRow;
export type AdRow = EntityRow;

interface EntityTablesProps {
  currency: string;
  campaigns: CampaignRow[];
  adSets: AdSetRow[];
  ads: AdRow[];
}

function cell(value: Metric, format: (value: number) => string): string {
  return value === null ? "—" : format(value);
}

function EntityTable({ title, rows, currency }: { title: string; rows: EntityRow[]; currency: string }) {
  const currencyFmt = (value: number) => formatBRCurrency(value, currency);

  return (
    <div className="mb-6 last:mb-0">
      <h3 className="mb-2 text-sm font-semibold text-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-foreground-secondary">Nenhum registro no período.</p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
                <th className="px-3 py-2">Nome</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Investimento</th>
                <th className="px-3 py-2">Impressões</th>
                <th className="px-3 py-2">Cliques</th>
                <th className="px-3 py-2">Leads</th>
                <th className="px-3 py-2">CPL</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const derived = computeDerivedMetrics(row.metrics);
                return (
                  <tr key={row.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-3 py-2 font-medium text-foreground">{row.name}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{row.status}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{currencyFmt(row.metrics.spend)}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{cell(row.metrics.impressions, formatBRNumber)}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{cell(row.metrics.clicks, formatBRNumber)}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{cell(row.metrics.leads, formatBRNumber)}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{cell(derived.cpl, currencyFmt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Tabelas de campanha/conjunto/anúncio do dashboard individual
// (docs/specs/03-meta-marketing.md §6) — mesma métrica-base
// (AggregatedMetrics) agregada em cada nível da hierarquia.
export function EntityTables({ currency, campaigns, adSets, ads }: EntityTablesProps) {
  return (
    <div>
      <EntityTable title="Campanhas" rows={campaigns} currency={currency} />
      <EntityTable title="Conjuntos de anúncios" rows={adSets} currency={currency} />
      <EntityTable title="Anúncios" rows={ads} currency={currency} />
    </div>
  );
}
