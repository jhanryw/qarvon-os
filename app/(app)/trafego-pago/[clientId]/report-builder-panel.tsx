"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { saveReportTemplateAction, deleteReportTemplateAction } from "@/app/(app)/trafego-pago/[clientId]/actions";
import {
  METRIC_LABELS,
  type ReportMetricKey,
} from "@/lib/meta-marketing/reports";
import {
  CUSTOM_CONVERSIONS_AVAILABLE,
  REPORT_TEMPLATE_LABELS,
  defaultReportBuilderConfig,
} from "@/lib/meta-marketing/report-builder/templates";
import { decodeReportBuilderConfig, encodeReportBuilderConfig } from "@/lib/meta-marketing/report-builder/query";
import type {
  EntitySelectionMode,
  RankingCountMode,
  RankingCriterion,
  ReportBlockId,
  ReportBuilderConfig,
  ReportTemplateId,
} from "@/lib/meta-marketing/report-builder/types";
import type { ReportTemplate } from "@/lib/meta-marketing/queries";

const PERIOD_PRESET_LABELS: Record<ReportBuilderConfig["periodPreset"], string> = {
  CUSTOM: "Personalizado",
  PREVIOUS_WEEK: "Semana anterior (segunda a domingo)",
  CURRENT_MONTH: "Mês atual",
  PREVIOUS_MONTH: "Mês anterior",
};

const RANKING_COUNT_LABELS: Record<RankingCountMode, string> = {
  TOP: "Top N",
  ALL: "Todos os anúncios",
  ALL_ACTIVE: "Todos os anúncios ativos",
  ALL_WITH_DELIVERY: "Todos com entrega no período",
  MANUAL: "Seleção manual (por nome)",
};

const RANKING_CRITERION_LABELS: Record<RankingCriterion, string> = {
  SPEND_DESC: "Maior investimento",
  IMPRESSIONS_DESC: "Maior número de impressões",
  CLICKS_DESC: "Maior número de cliques",
  CONVERSATIONS_DESC: "Maior número de conversas",
  LEADS_DESC: "Maior número de leads",
  PURCHASES_DESC: "Maior número de compras",
  CPA_ASC: "Menor custo por resultado",
  CTR_DESC: "Maior CTR",
  CPC_ASC: "Menor CPC",
  ROAS_DESC: "Maior ROAS",
};

const BLOCK_TITLES: Record<ReportBlockId, string> = {
  SUMMARY: "Resumo geral",
  CAMPAIGNS: "Campanhas",
  ADSETS: "Conjuntos de anúncios",
  RANKING: "Ranking de anúncios",
  NOTES: "Observações e otimizações",
};

const ALL_METRIC_KEYS = Object.keys(METRIC_LABELS) as ReportMetricKey[];

interface ReportBuilderPanelProps {
  accountId: string;
  initialConfig: ReportBuilderConfig;
  reportText: string;
  warnings: string[];
  campaigns: { id: string; name: string }[];
  adSets: { id: string; name: string }[];
  templates: ReportTemplate[];
  hasBudgetPeriod: boolean;
}

// Construtor avançado de relatórios (ETAPA 4) — UI em 3 partes
// (configuração principal / customização avançada colapsável / preview)
// conforme especificado. A configuração inteira vive num único estado
// client (pequeno — um objeto de config, nunca os arrays de
// campanhas/conjuntos/anúncios, que permanecem só no servidor) e é
// enviada ao servidor via navegação GET (?cfg=...) — o texto final é
// sempre recomputado no servidor a partir dos dados já carregados em
// page.tsx, nunca no client (requisito de performance #10: ranking sobre
// milhares de anúncios nunca acontece no browser).
export function ReportBuilderPanel({
  accountId,
  initialConfig,
  reportText,
  warnings,
  campaigns,
  adSets,
  templates,
  hasBudgetPeriod,
}: ReportBuilderPanelProps) {
  const router = useRouter();
  const [config, setConfig] = useState<ReportBuilderConfig>(initialConfig);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  const dirty = useMemo(() => JSON.stringify(config) !== JSON.stringify(initialConfig), [config, initialConfig]);

  function applyAndReload(next: ReportBuilderConfig) {
    setConfig(next);
    const params = new URLSearchParams(window.location.search);
    params.set("cfg", encodeReportBuilderConfig(next));
    router.push(`?${params.toString()}`);
  }

  function handleTemplateChange(id: string) {
    const custom = templates.find((t) => t.id === id);
    if (custom) {
      setSelectedTemplateId(custom.id);
      applyAndReload(decodeReportBuilderConfig(JSON.stringify(custom.config)));
      return;
    }
    setSelectedTemplateId(null);
    applyAndReload(defaultReportBuilderConfig(id as ReportTemplateId));
  }

  function updateBlock(blockId: ReportBlockId, patch: Partial<{ enabled: boolean; metrics: ReportMetricKey[] }>) {
    setConfig((current) => ({
      ...current,
      blocks: current.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    }));
  }

  function toggleBlockMetric(blockId: ReportBlockId, metric: ReportMetricKey) {
    const block = config.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const metrics = block.metrics.includes(metric) ? block.metrics.filter((m) => m !== metric) : [...block.metrics, metric];
    updateBlock(blockId, { metrics });
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleSaveTemplate(isDefault: boolean) {
    if (!templateName.trim() && !selectedTemplateId) {
      setMessage({ kind: "error", text: "Informe um nome para o modelo." });
      return;
    }
    startTransition(async () => {
      const result = await saveReportTemplateAction({
        id: selectedTemplateId ?? undefined,
        adAccountId: accountId,
        name: templateName.trim() || templates.find((t) => t.id === selectedTemplateId)?.name || config.title,
        config,
        isDefault,
      });
      if (result.success) {
        setMessage({ kind: "success", text: "Modelo salvo." });
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao salvar modelo." });
      }
    });
  }

  function handleDeleteTemplate() {
    if (!selectedTemplateId) return;
    startTransition(async () => {
      const result = await deleteReportTemplateAction({ reportTemplateId: selectedTemplateId });
      if (result.success) {
        setSelectedTemplateId(null);
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao excluir modelo." });
      }
    });
  }

  const hasIncompleteData = warnings.length > 0;

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-semibold text-foreground">Construtor de relatório</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <Label>Modelo</Label>
          <Select
            value={selectedTemplateId ?? config.templateId}
            onChange={(event) => handleTemplateChange(event.target.value)}
          >
            {(Object.keys(REPORT_TEMPLATE_LABELS) as ReportTemplateId[])
              .filter((id) => id !== "CUSTOM")
              .map((id) => (
                <option key={id} value={id} disabled={id === "CUSTOM_CONVERSIONS" && !CUSTOM_CONVERSIONS_AVAILABLE}>
                  {REPORT_TEMPLATE_LABELS[id]}
                  {id === "CUSTOM_CONVERSIONS" && !CUSTOM_CONVERSIONS_AVAILABLE ? " (indisponível)" : ""}
                </option>
              ))}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.is_default ? " (padrão da conta)" : ""}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Período</Label>
          <Select
            value={config.periodPreset}
            onChange={(event) => setConfig((c) => ({ ...c, periodPreset: event.target.value as ReportBuilderConfig["periodPreset"] }))}
          >
            {Object.entries(PERIOD_PRESET_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-1.5 text-sm text-foreground-secondary">
            <input
              type="checkbox"
              checked={config.includeComparison}
              onChange={(event) => setConfig((c) => ({ ...c, includeComparison: event.target.checked }))}
            />
            Comparar com período anterior
          </label>
        </div>
      </div>

      {config.periodPreset === "CUSTOM" && (
        <div className="grid grid-cols-2 gap-3 sm:w-1/2">
          <div>
            <Label>De</Label>
            <Input
              type="date"
              value={config.customSince ?? ""}
              onChange={(event) => setConfig((c) => ({ ...c, customSince: event.target.value || null }))}
            />
          </div>
          <div>
            <Label>Até</Label>
            <Input
              type="date"
              value={config.customUntil ?? ""}
              onChange={(event) => setConfig((c) => ({ ...c, customUntil: event.target.value || null }))}
            />
          </div>
        </div>
      )}

      <div>
        <Label>Título do relatório</Label>
        <Input value={config.title} onChange={(event) => setConfig((c) => ({ ...c, title: event.target.value }))} />
      </div>

      <details className="rounded-md border border-border-subtle p-3">
        <summary className="cursor-pointer text-sm font-medium text-foreground">Configuração avançada</summary>

        <div className="mt-3 space-y-4">
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-foreground-muted">Entidades incluídas</p>
            <label className="mr-4 flex items-center gap-1.5 text-sm text-foreground-secondary">
              <input
                type="checkbox"
                checked={config.entityFilter.onlyActive}
                onChange={(event) =>
                  setConfig((c) => ({ ...c, entityFilter: { ...c.entityFilter, onlyActive: event.target.checked } }))
                }
              />
              Somente atualmente ativas
            </label>
            <label className="flex items-center gap-1.5 text-sm text-foreground-secondary">
              <input
                type="checkbox"
                checked={config.entityFilter.onlyWithDelivery}
                onChange={(event) =>
                  setConfig((c) => ({ ...c, entityFilter: { ...c.entityFilter, onlyWithDelivery: event.target.checked } }))
                }
              />
              Somente com entrega no período
            </label>

            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <EntityPicker
                label="Campanhas"
                items={campaigns}
                mode={config.entityFilter.campaignMode}
                selectedIds={config.entityFilter.campaignIds}
                onChange={(mode, ids) =>
                  setConfig((c) => ({ ...c, entityFilter: { ...c.entityFilter, campaignMode: mode, campaignIds: ids } }))
                }
              />
              <EntityPicker
                label="Conjuntos de anúncios"
                items={adSets}
                mode={config.entityFilter.adSetMode}
                selectedIds={config.entityFilter.adSetIds}
                onChange={(mode, ids) =>
                  setConfig((c) => ({ ...c, entityFilter: { ...c.entityFilter, adSetMode: mode, adSetIds: ids } }))
                }
              />
            </div>
          </div>

          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-foreground-muted">Blocos do relatório</p>
            <div className="space-y-3">
              {config.blocks.map((block) => (
                <div key={block.id} className="rounded-md border border-border-subtle p-2">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <input type="checkbox" checked={block.enabled} onChange={(event) => updateBlock(block.id, { enabled: event.target.checked })} />
                    {BLOCK_TITLES[block.id]}
                  </label>
                  {block.id !== "NOTES" && block.enabled && (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {ALL_METRIC_KEYS.map((metric) => (
                        <button
                          key={metric}
                          type="button"
                          onClick={() => toggleBlockMetric(block.id, metric)}
                          className={
                            block.metrics.includes(metric)
                              ? "rounded-sm bg-accent-subtle px-2 py-0.5 text-xs text-accent"
                              : "rounded-sm bg-surface-hover px-2 py-0.5 text-xs text-foreground-secondary hover:bg-accent-subtle hover:text-accent"
                          }
                        >
                          {METRIC_LABELS[metric]}
                        </button>
                      ))}
                    </div>
                  )}
                  {block.id === "NOTES" && block.enabled && (
                    <div className="mt-2 space-y-2">
                      <div>
                        <Label>Observações</Label>
                        <textarea
                          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
                          rows={2}
                          value={config.notes}
                          onChange={(event) => setConfig((c) => ({ ...c, notes: event.target.value }))}
                        />
                      </div>
                      <div>
                        <Label>Otimizações realizadas</Label>
                        <textarea
                          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
                          rows={2}
                          value={config.optimizationsPerformed}
                          onChange={(event) => setConfig((c) => ({ ...c, optimizationsPerformed: event.target.value }))}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-border-subtle p-2">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-foreground-muted">Ranking de anúncios</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <Label>Quantidade</Label>
                <Select
                  value={config.ranking.countMode}
                  onChange={(event) =>
                    setConfig((c) => ({ ...c, ranking: { ...c.ranking, countMode: event.target.value as RankingCountMode } }))
                  }
                >
                  {Object.entries(RANKING_COUNT_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
              {config.ranking.countMode === "TOP" && (
                <div>
                  <Label>Top</Label>
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    value={config.ranking.topCount}
                    onChange={(event) =>
                      setConfig((c) => ({ ...c, ranking: { ...c.ranking, topCount: Number(event.target.value) || 1 } }))
                    }
                  />
                </div>
              )}
              <div>
                <Label>Ordenar por</Label>
                <Select
                  value={config.ranking.criterion}
                  onChange={(event) =>
                    setConfig((c) => ({ ...c, ranking: { ...c.ranking, criterion: event.target.value as RankingCriterion } }))
                  }
                >
                  {Object.entries(RANKING_CRITERION_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Investimento mínimo</Label>
                <Input
                  type="number"
                  min={0}
                  value={config.ranking.minInvestment ?? ""}
                  onChange={(event) =>
                    setConfig((c) => ({
                      ...c,
                      ranking: { ...c.ranking, minInvestment: event.target.value === "" ? null : Number(event.target.value) },
                    }))
                  }
                />
              </div>
              <div>
                <Label>Resultados mínimos</Label>
                <Input
                  type="number"
                  min={0}
                  value={config.ranking.minResults ?? ""}
                  onChange={(event) =>
                    setConfig((c) => ({
                      ...c,
                      ranking: { ...c.ranking, minResults: event.target.value === "" ? null : Number(event.target.value) },
                    }))
                  }
                />
              </div>
            </div>
            {config.ranking.countMode === "MANUAL" && (
              <div className="mt-2">
                <Label>Nomes dos anúncios (um por linha)</Label>
                <textarea
                  className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
                  rows={3}
                  value={config.ranking.manualAdNames.join("\n")}
                  onChange={(event) =>
                    setConfig((c) => ({ ...c, ranking: { ...c.ranking, manualAdNames: event.target.value.split("\n") } }))
                  }
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-1.5 text-sm text-foreground-secondary">
              <input
                type="checkbox"
                checked={config.includeBudgetInfo}
                disabled={!hasBudgetPeriod}
                onChange={(event) => setConfig((c) => ({ ...c, includeBudgetInfo: event.target.checked }))}
              />
              Incluir informações de verba{!hasBudgetPeriod ? " (sem período ativo)" : ""}
            </label>
            <label className="flex items-center gap-1.5 text-sm text-foreground-secondary">
              <input
                type="checkbox"
                checked={config.useEmoji}
                onChange={(event) => setConfig((c) => ({ ...c, useEmoji: event.target.checked }))}
              />
              Usar emojis
            </label>
          </div>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => applyAndReload(config)} disabled={!dirty}>
          Gerar relatório
        </Button>
        <Input
          placeholder="Nome do modelo para salvar"
          value={templateName}
          onChange={(event) => setTemplateName(event.target.value)}
          className="w-56"
        />
        <Button type="button" variant="secondary" onClick={() => handleSaveTemplate(false)} disabled={isPending}>
          Salvar modelo
        </Button>
        <Button type="button" variant="secondary" onClick={() => handleSaveTemplate(true)} disabled={isPending}>
          Salvar como padrão da conta
        </Button>
        {selectedTemplateId && (
          <Button type="button" variant="ghost" onClick={handleDeleteTemplate} disabled={isPending}>
            Excluir modelo
          </Button>
        )}
      </div>
      {message && (
        <p className={message.kind === "success" ? "text-sm text-success" : "text-sm text-danger"}>{message.text}</p>
      )}

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-foreground-muted">Pré-visualização</p>
        {hasIncompleteData ? (
          <div className="rounded-md border border-warning-subtle bg-warning-subtle/10 p-3 text-sm text-warning">
            {warnings.join(" ")}
          </div>
        ) : null}
        <div className="rounded-md border border-border-subtle bg-background-subtle p-3">
          <pre className="whitespace-pre-wrap text-sm text-foreground">{reportText}</pre>
        </div>
        <Button type="button" variant="secondary" className="mt-3" onClick={handleCopy}>
          {copied ? "Copiado!" : "Copiar relatório"}
        </Button>
      </div>
    </div>
  );
}

function EntityPicker({
  label,
  items,
  mode,
  selectedIds,
  onChange,
}: {
  label: string;
  items: { id: string; name: string }[];
  mode: EntitySelectionMode;
  selectedIds: string[];
  onChange: (mode: EntitySelectionMode, ids: string[]) => void;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Select value={mode} onChange={(event) => onChange(event.target.value as EntitySelectionMode, selectedIds)}>
        <option value="ALL">Todas</option>
        <option value="SPECIFIC">Específicas</option>
      </Select>
      {mode === "SPECIFIC" && (
        <div className="mt-1 max-h-32 space-y-1 overflow-y-auto rounded-md border border-border-subtle p-2">
          {items.length === 0 && <p className="text-xs text-foreground-muted">Nenhuma disponível.</p>}
          {items.map((item) => (
            <label key={item.id} className="flex items-center gap-1.5 text-xs text-foreground-secondary">
              <input
                type="checkbox"
                checked={selectedIds.includes(item.id)}
                onChange={() =>
                  onChange(mode, selectedIds.includes(item.id) ? selectedIds.filter((id) => id !== item.id) : [...selectedIds, item.id])
                }
              />
              {item.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
