"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { costPerResult, type ConversationStats, type ResultResolution, type RowResult } from "@/lib/meta-marketing/results";
import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";
import type { AggregatedMetrics, Metric } from "@/lib/meta-marketing/types";

export interface EntityRow {
  id: string;
  name: string;
  status: string;
  metrics: AggregatedMetrics;
  // Parte de conversas dos conjuntos elegíveis (null = não aplicável).
  conv: ConversationStats | null;
  // Resultado da meta de desempenho (results.ts).
  result: RowResult;
}
export type CampaignRow = EntityRow;
export interface AdSetRow extends EntityRow {
  campaignId: string;
  resolution: ResultResolution;
}
export interface AdRow extends EntityRow {
  adSetId: string;
}

interface EntityTablesProps {
  currency: string;
  campaigns: CampaignRow[];
  adSets: AdSetRow[];
  ads: AdRow[];
}

type Level = "campaigns" | "adSets" | "ads";
type SortKey = "name" | "spend" | "impressions" | "clicks" | "leads" | "cpl" | "conversationsStarted";

const LEVEL_LABEL: Record<Level, string> = {
  campaigns: "Campanhas",
  adSets: "Conjuntos de anúncios",
  ads: "Anúncios",
};

function resultCell(result: RowResult, currencyFmt: (value: number) => string): string {
  switch (result.state) {
    case "OK": {
      const count = result.count === null ? "indisponível" : formatBRNumber(result.count);
      const cost = result.cost === null ? "—" : currencyFmt(result.cost);
      return `${count} ${result.label.toLowerCase()} · ${cost}${result.partial ? " (parcial)" : ""}`;
    }
    case "MIXED":
      return "Resultados distintos";
    case "UNSUPPORTED":
      return `Meta não suportada (${result.goal})`;
    case "UNKNOWN":
      return "—";
  }
}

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

function useTableState(rows: EntityRow[]) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDesc, setSortDesc] = useState(true);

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
    if (key === sortKey) setSortDesc((current) => !current);
    else {
      setSortKey(key);
      setSortDesc(true);
    }
  }

  return { search, setSearch, sortKey, sortDesc, toggleSort, visibleRows };
}

function EntityTable({
  rows,
  currency,
  onRowClick,
}: {
  rows: EntityRow[];
  currency: string;
  onRowClick?: (row: EntityRow) => void;
}) {
  const { search, setSearch, sortKey, sortDesc, toggleSort, visibleRows } = useTableState(rows);
  const currencyFmt = (value: number) => formatBRCurrency(value, currency);

  function headerButton(key: SortKey, label: string) {
    return (
      <button type="button" onClick={() => toggleSort(key)} className="flex items-center gap-1 hover:text-foreground">
        {label}
        {sortKey === key && <span aria-hidden="true">{sortDesc ? "↓" : "↑"}</span>}
      </button>
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-end">
        {rows.length > 0 && (
          <Input
            type="search"
            placeholder="Buscar por nome..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-8 w-56 text-xs"
            aria-label="Buscar"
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
                <th className="px-3 py-2">{headerButton("conversationsStarted", "Conversas")}</th>
                <th className="px-3 py-2">Custo/conversa</th>
                <th className="px-3 py-2">Resultado (meta)</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const derived = computeDerivedMetrics(row.metrics);
                const delivered = hadDelivery(row.metrics);
                return (
                  <tr
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`border-b border-border-subtle last:border-0 ${onRowClick ? "cursor-pointer hover:bg-surface-hover" : ""}`}
                  >
                    <td className="px-3 py-2 font-medium text-foreground">
                      {row.name}
                      {onRowClick && <span className="ml-1 text-foreground-muted">→</span>}
                    </td>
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
                    <td className="px-3 py-2 text-foreground-secondary">
                      {row.conv ? cell(row.conv.conversations, formatBRNumber) : "—"}
                    </td>
                    <td className="px-3 py-2 text-foreground-secondary">
                      {row.conv ? cell(costPerResult(row.conv.spend, row.conv.conversations), currencyFmt) : "—"}
                    </td>
                    <td className="px-3 py-2 text-foreground-secondary">{resultCell(row.result, currencyFmt)}</td>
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

// Navegação hierárquica Conta→Campanha→Conjunto→Anúncio (briefing §9.6,
// revisão de UX) — abas por nível (nunca páginas intermediárias) +
// breadcrumb do caminho escolhido. Clicar numa campanha filtra os
// conjuntos dela; clicar num conjunto filtra os anúncios dele; qualquer
// aba pode ser reaberta em "todos os registros" a qualquer momento. Os
// dados dos 3 níveis já chegam prontos de page.tsx (uma consulta em lote
// por nível, hotfix P0) — esta navegação só FILTRA no cliente o que já
// foi carregado, sem nenhuma requisição nova; período, conta e
// comparações do restante da página não são afetados por navegar aqui.
export function EntityTables({ currency, campaigns, adSets, ads }: EntityTablesProps) {
  const [level, setLevel] = useState<Level>("campaigns");
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignRow | null>(null);
  const [selectedAdSet, setSelectedAdSet] = useState<AdSetRow | null>(null);

  const visibleAdSets = selectedCampaign ? adSets.filter((adSet) => adSet.campaignId === selectedCampaign.id) : adSets;
  const visibleAds = selectedAdSet ? ads.filter((ad) => ad.adSetId === selectedAdSet.id) : ads;

  function goToLevel(target: Level) {
    setLevel(target);
    if (target === "campaigns") {
      setSelectedCampaign(null);
      setSelectedAdSet(null);
    } else if (target === "adSets") {
      setSelectedAdSet(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <nav className="flex items-center gap-1 text-sm">
          <button
            type="button"
            onClick={() => goToLevel("campaigns")}
            className={level === "campaigns" ? "font-semibold text-foreground" : "text-foreground-secondary hover:text-foreground"}
          >
            Campanhas ({campaigns.length})
          </button>
          {selectedCampaign && (
            <>
              <span className="text-foreground-muted">/</span>
              <button
                type="button"
                onClick={() => goToLevel("adSets")}
                className={level === "adSets" ? "font-semibold text-foreground" : "text-foreground-secondary hover:text-foreground"}
              >
                {selectedCampaign.name} — Conjuntos ({visibleAdSets.length})
              </button>
            </>
          )}
          {selectedAdSet && (
            <>
              <span className="text-foreground-muted">/</span>
              <span className="font-semibold text-foreground">{selectedAdSet.name} — Anúncios ({visibleAds.length})</span>
            </>
          )}
        </nav>
        <div className="flex gap-1 rounded-md bg-surface-hover p-0.5 text-xs">
          {(["campaigns", "adSets", "ads"] as Level[]).map((candidate) => (
            <button
              key={candidate}
              type="button"
              onClick={() => setLevel(candidate)}
              className={`rounded px-2 py-1 ${level === candidate ? "bg-surface text-foreground shadow-sm" : "text-foreground-secondary"}`}
            >
              {LEVEL_LABEL[candidate]} ({candidate === "campaigns" ? campaigns.length : candidate === "adSets" ? adSets.length : ads.length})
            </button>
          ))}
        </div>
      </div>

      {level === "campaigns" && (
        <EntityTable
          rows={campaigns}
          currency={currency}
          onRowClick={(row) => {
            setSelectedCampaign(row as CampaignRow);
            setSelectedAdSet(null);
            setLevel("adSets");
          }}
        />
      )}
      {level === "adSets" && (
        <EntityTable
          rows={visibleAdSets}
          currency={currency}
          onRowClick={(row) => {
            setSelectedAdSet(row as AdSetRow);
            setLevel("ads");
          }}
        />
      )}
      {level === "ads" && <EntityTable rows={visibleAds} currency={currency} />}
    </div>
  );
}
