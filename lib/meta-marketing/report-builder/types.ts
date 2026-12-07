import type { PeriodPreset } from "@/lib/meta-marketing/dates";
import type { ReportMetricKey } from "@/lib/meta-marketing/reports";

// Construtor avançado de relatórios (ETAPA 4) — tipos puros, sem I/O.
// Separação de responsabilidades exigida: este arquivo só descreve a
// CONFIGURAÇÃO de um relatório; consulta/agregação (queries.ts),
// ranking (ranking.ts), formatação (format.ts) e persistência
// (templates-queries.ts) vivem em módulos próprios — nenhum depende do
// outro em sentido circular, e nenhum conhece Supabase/React.

export type ReportTemplateId =
  | "EXECUTIVE_SUMMARY"
  | "CAMPAIGN_PERFORMANCE"
  | "ADSET_PERFORMANCE"
  | "BEST_ADS"
  | "FULL_REPORT"
  | "CUSTOM_CONVERSIONS"
  | "CUSTOM";

export type ReportBlockId = "SUMMARY" | "CAMPAIGNS" | "ADSETS" | "RANKING" | "NOTES";

export interface ReportBlockConfig {
  id: ReportBlockId;
  title: string;
  enabled: boolean;
  metrics: ReportMetricKey[];
}

// Critérios de ordenação do ranking de anúncios — todos os exigidos pela
// especificação. Cada um tem uma "direção" fixa (maior ou menor valor
// primeiro) definida em ranking.ts, nunca configurável pelo usuário (uma
// ordenação "lowest cost" invertida não faz sentido de negócio).
export type RankingCriterion =
  | "SPEND_DESC"
  | "IMPRESSIONS_DESC"
  | "CLICKS_DESC"
  | "CONVERSATIONS_DESC"
  | "LEADS_DESC"
  | "PURCHASES_DESC"
  | "CPA_ASC"
  | "CTR_DESC"
  | "CPC_ASC"
  | "ROAS_DESC";

export type RankingCountMode = "TOP" | "ALL" | "ALL_ACTIVE" | "ALL_WITH_DELIVERY" | "MANUAL";

export interface RankingConfig {
  countMode: RankingCountMode;
  topCount: number; // usado só quando countMode === "TOP"
  criterion: RankingCriterion;
  minInvestment: number | null;
  minResults: number | null;
  // Seleção manual simplificada (ETAPA 4, limitação documentada em
  // docs/UX_AUDIT.md): nomes de anúncio, um por linha, casados
  // server-side — não um seletor interativo rico, desproporcional diante
  // de contas com milhares de anúncios (CLAUDE.md §13/§17).
  manualAdNames: string[];
}

export type EntitySelectionMode = "ALL" | "SPECIFIC";

export interface EntityFilterConfig {
  campaignMode: EntitySelectionMode;
  campaignIds: string[];
  adSetMode: EntitySelectionMode;
  adSetIds: string[];
  onlyActive: boolean;
  onlyWithDelivery: boolean;
}

export interface ReportBuilderConfig {
  templateId: ReportTemplateId;
  title: string;
  periodPreset: PeriodPreset;
  customSince: string | null;
  customUntil: string | null;
  includeComparison: boolean;
  entityFilter: EntityFilterConfig;
  blocks: ReportBlockConfig[];
  ranking: RankingConfig;
  notes: string;
  optimizationsPerformed: string;
  includeBudgetInfo: boolean;
  useEmoji: boolean;
}
