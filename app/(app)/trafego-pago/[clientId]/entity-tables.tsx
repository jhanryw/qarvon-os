"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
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

type SortKey = "name" | "spend" | "impressions" | "clicks" | "leads" | "cpl";

function cell(value: Metric, format: (value: number) => string): string {
  return value === null ? "—" : format(value);
}

// "Com entrega no período" é derivado dos próprios números do período
// (spend > 0 ou impressões > 0), nunca do status cadastral da entidade
// (ACTIVE/PAUSED na Meta) — uma entidade pode estar ACTIVE sem ter
// veiculado nada no intervalo filtrado, e uma PAUSED pode ter veiculado
// antes de pausar dentro do período (briefing: "distinguir claramente
// status atual vs. entrega histórica").
function hadDelivery(metrics: AggregatedMetrics): boolean {
  return metrics.spend > 0 || (metrics.impressions ?? 0) > 0;
}

function sortValue(row: EntityRow, key: SortKey): number | string {
  if (key === "name") return row.name.toLowerCase();
  if (key === "cpl") return computeDerivedMetrics(row.metrics).cpl ?? -1;
  if (key === "spend") return row.metrics.spend;
  return row.metrics[key] ?? -1;
}

function EntityTable({ title, rows, currency }: { title: string; rows: EntityRow[]; currency: string }) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDesc, setSortDesc] = useState(true);
  const currencyFmt = (value: number) => formatBRCurrency(value, currency);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = term ? rows.filter((row) => row.name.toLowerCase().includes(term)) : rows;
    return [...filtered].sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDesc ? -cmp : cmp;
    });
  }, [rows, search, sortKey, sortDesc]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDesc((current) => !current);
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
  }

  function headerButton(key: SortKey, label: string) {
    return (
      <button type="button" onClick={() => toggleSort(key)} className="flex items-center gap-1 hover:text-foreground">
        {label}
        {sortKey === key && <span aria-hidden="true">{sortDesc ? "↓" : "↑"}</span>}
      </button>
    );
  }

  return (
    <div className="mb-6 last:mb-0">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">
          {title} <span className="font-normal text-foreground-muted">({rows.length})</span>
        </h3>
        {rows.length > 0 && (
          <Input
            type="search"
            placeholder="Buscar por nome..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-8 w-56 text-xs"
            aria-label={`Buscar em ${title}`}
          />
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-foreground-secondary">Nenhum registro no período.</p>
      ) : visibleRows.length === 0 ? (
        <p className="text-sm text-foreground-secondary">Nenhum resultado para &quot;{search}&quot;.</p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
                <th className="px-3 py-2">{headerButton("name", "Nome")}</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Entrega</th>
                <th className="px-3 py-2">{headerButton("spend", "Investimento")}</th>
                <th className="px-3 py-2">{headerButton("impressions", "Impressões")}</th>
                <th className="px-3 py-2">{headerButton("clicks", "Cliques")}</th>
                <th className="px-3 py-2">{headerButton("leads", "Leads")}</th>
                <th className="px-3 py-2">{headerButton("cpl", "CPL")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const derived = computeDerivedMetrics(row.metrics);
                const delivered = hadDelivery(row.metrics);
                return (
                  <tr key={row.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-3 py-2 font-medium text-foreground">{row.name}</td>
                    <td className="px-3 py-2 text-foreground-secondary">{row.status}</td>
                    <td className="px-3 py-2">
                      <span className={delivered ? "text-success" : "text-foreground-muted"}>
                        {delivered ? "Com entrega" : "Sem entrega"}
                      </span>
                    </td>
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
// (AggregatedMetrics) agregada em cada nível da hierarquia. Busca,
// ordenação por coluna e distinção "com/sem entrega no período" (briefing
// §9.6) adicionadas na reformulação de UX — sem paginação server-side:
// volume por nível é o de campanhas/conjuntos/anúncios de UM cliente
// (dezenas a poucas centenas), filtrado/ordenado no cliente é suficiente
// (CLAUDE.md §14: não otimizar sem necessidade demonstrada).
export function EntityTables({ currency, campaigns, adSets, ads }: EntityTablesProps) {
  return (
    <div>
      <EntityTable title="Campanhas" rows={campaigns} currency={currency} />
      <EntityTable title="Conjuntos de anúncios" rows={adSets} currency={currency} />
      <EntityTable title="Anúncios" rows={ads} currency={currency} />
    </div>
  );
}
