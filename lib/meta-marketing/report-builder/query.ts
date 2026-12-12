import type { PeriodPreset } from "@/lib/meta-marketing/dates";
import type { ReportMetricKey } from "@/lib/meta-marketing/reports";
import {
  defaultReportBuilderConfig,
  REPORT_TEMPLATE_LABELS,
} from "@/lib/meta-marketing/report-builder/templates";
import type {
  EntityFilterConfig,
  EntitySelectionMode,
  RankingConfig,
  RankingCountMode,
  RankingCriterion,
  ReportBlockConfig,
  ReportBlockId,
  ReportBuilderConfig,
  ReportTemplateId,
} from "@/lib/meta-marketing/report-builder/types";

// A configuração inteira do construtor de relatórios viaja num único
// parâmetro de URL (`cfg`, JSON) em vez de um campo por opção —
// decisão deliberada (docs/DECISIONS.md): a configuração tem estrutura
// aninhada (blocos → métricas; ranking → vários campos) que um
// `<form method="get">` plano não representa bem sem duplicar a lógica
// de parsing em dezenas de campos nomeados. O servidor nunca confia na
// estrutura recebida: todo valor é validado individualmente abaixo e
// qualquer campo ausente/inválido cai no default — nunca lança, nunca
// corrompe o relatório (CLAUDE.md §7, "nunca aproximar" é sobre dados de
// negócio, não sobre robustez de parsing de UI).
export function encodeReportBuilderConfig(config: ReportBuilderConfig): string {
  return JSON.stringify(config);
}

const TEMPLATE_IDS = Object.keys(REPORT_TEMPLATE_LABELS) as ReportTemplateId[];
const BLOCK_IDS: ReportBlockId[] = ["SUMMARY", "CAMPAIGNS", "ADSETS", "RANKING", "NOTES"];
const PERIOD_PRESETS: PeriodPreset[] = ["CUSTOM", "PREVIOUS_WEEK", "CURRENT_MONTH", "PREVIOUS_MONTH"];
const RANKING_CRITERIA: RankingCriterion[] = [
  "SPEND_DESC",
  "IMPRESSIONS_DESC",
  "CLICKS_DESC",
  "CONVERSATIONS_DESC",
  "LEADS_DESC",
  "PURCHASES_DESC",
  "CPA_ASC",
  "CTR_DESC",
  "CPC_ASC",
  "ROAS_DESC",
];
const RANKING_COUNT_MODES: RankingCountMode[] = ["TOP", "ALL", "ALL_ACTIVE", "ALL_WITH_DELIVERY", "MANUAL"];
const SELECTION_MODES: EntitySelectionMode[] = ["ALL", "SPECIFIC"];
const METRIC_KEYS: ReportMetricKey[] = [
  "spend",
  "impressions",
  "clicks",
  "leads",
  "conversationsStarted",
  "purchases",
  "conversionValue",
  "addToCart",
  "cpm",
  "cpc",
  "ctr",
  "cpl",
  "cpa",
  "cpConversation",
  "roas",
];

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function sanitizeMetrics(value: unknown): ReportMetricKey[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is ReportMetricKey => METRIC_KEYS.includes(v as ReportMetricKey));
}

function sanitizeBlock(raw: unknown, fallback: ReportBlockConfig): ReportBlockConfig {
  if (typeof raw !== "object" || raw === null) return fallback;
  const obj = raw as Record<string, unknown>;
  return {
    id: fallback.id,
    title: typeof obj.title === "string" && obj.title.trim() ? obj.title : fallback.title,
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : fallback.enabled,
    metrics: Array.isArray(obj.metrics) ? sanitizeMetrics(obj.metrics) : fallback.metrics,
  };
}

function sanitizeEntityFilter(raw: unknown, fallback: EntityFilterConfig): EntityFilterConfig {
  if (typeof raw !== "object" || raw === null) return fallback;
  const obj = raw as Record<string, unknown>;
  return {
    campaignMode: SELECTION_MODES.includes(obj.campaignMode as EntitySelectionMode)
      ? (obj.campaignMode as EntitySelectionMode)
      : fallback.campaignMode,
    campaignIds: sanitizeStringArray(obj.campaignIds),
    adSetMode: SELECTION_MODES.includes(obj.adSetMode as EntitySelectionMode)
      ? (obj.adSetMode as EntitySelectionMode)
      : fallback.adSetMode,
    adSetIds: sanitizeStringArray(obj.adSetIds),
    onlyActive: typeof obj.onlyActive === "boolean" ? obj.onlyActive : fallback.onlyActive,
    onlyWithDelivery: typeof obj.onlyWithDelivery === "boolean" ? obj.onlyWithDelivery : fallback.onlyWithDelivery,
  };
}

function sanitizeRanking(raw: unknown, fallback: RankingConfig): RankingConfig {
  if (typeof raw !== "object" || raw === null) return fallback;
  const obj = raw as Record<string, unknown>;
  const topCount = typeof obj.topCount === "number" && obj.topCount > 0 ? Math.min(Math.floor(obj.topCount), 1000) : fallback.topCount;
  const minInvestment = typeof obj.minInvestment === "number" && obj.minInvestment >= 0 ? obj.minInvestment : null;
  const minResults = typeof obj.minResults === "number" && obj.minResults >= 0 ? obj.minResults : null;
  return {
    countMode: RANKING_COUNT_MODES.includes(obj.countMode as RankingCountMode) ? (obj.countMode as RankingCountMode) : fallback.countMode,
    topCount,
    criterion: RANKING_CRITERIA.includes(obj.criterion as RankingCriterion) ? (obj.criterion as RankingCriterion) : fallback.criterion,
    minInvestment,
    minResults,
    manualAdNames: sanitizeStringArray(obj.manualAdNames),
  };
}

export function decodeReportBuilderConfig(raw: string | undefined): ReportBuilderConfig {
  const fallback = defaultReportBuilderConfig("EXECUTIVE_SUMMARY");
  if (!raw) return fallback;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (typeof parsed !== "object" || parsed === null) return fallback;
  const obj = parsed as Record<string, unknown>;

  const templateId = TEMPLATE_IDS.includes(obj.templateId as ReportTemplateId)
    ? (obj.templateId as ReportTemplateId)
    : fallback.templateId;
  const base = defaultReportBuilderConfig(templateId);

  const blocksById = new Map(base.blocks.map((b) => [b.id, b]));
  const blocks: ReportBlockConfig[] = Array.isArray(obj.blocks)
    ? BLOCK_IDS.map((id) => {
        const fallbackBlock = blocksById.get(id) ?? { id, title: id, enabled: false, metrics: [] };
        const raw = (obj.blocks as unknown[]).find((b) => typeof b === "object" && b !== null && (b as Record<string, unknown>).id === id);
        return sanitizeBlock(raw, fallbackBlock);
      })
    : base.blocks;

  return {
    templateId,
    title: typeof obj.title === "string" && obj.title.trim() ? obj.title.slice(0, 120) : base.title,
    periodPreset: PERIOD_PRESETS.includes(obj.periodPreset as PeriodPreset) ? (obj.periodPreset as PeriodPreset) : base.periodPreset,
    customSince: typeof obj.customSince === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.customSince) ? obj.customSince : null,
    customUntil: typeof obj.customUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.customUntil) ? obj.customUntil : null,
    includeComparison: typeof obj.includeComparison === "boolean" ? obj.includeComparison : base.includeComparison,
    entityFilter: sanitizeEntityFilter(obj.entityFilter, base.entityFilter),
    blocks,
    ranking: sanitizeRanking(obj.ranking, base.ranking),
    notes: typeof obj.notes === "string" ? obj.notes.slice(0, 2000) : base.notes,
    optimizationsPerformed: typeof obj.optimizationsPerformed === "string" ? obj.optimizationsPerformed.slice(0, 2000) : base.optimizationsPerformed,
    includeBudgetInfo: typeof obj.includeBudgetInfo === "boolean" ? obj.includeBudgetInfo : base.includeBudgetInfo,
    useEmoji: typeof obj.useEmoji === "boolean" ? obj.useEmoji : base.useEmoji,
  };
}
