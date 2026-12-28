import {
  ADD_TO_CART_ACTION_TYPES,
  CONVERSATION_ACTION_TYPES,
  LEAD_ACTION_TYPES,
  PURCHASE_ACTION_TYPES,
  pickActionValue,
  type GraphAction,
} from "@/lib/meta-marketing/action-types";
import type { MetricEntityType } from "@/lib/meta-marketing/types";

// Garante o prefixo "act_" exigido pela Marketing API para o ID de conta
// em qualquer endpoint (docs/REFERENCES.md item 3 — mesmo padrão
// confirmado em facebook_service.py do nalarin-agentic-ads-studio).
export function withAccountPrefix(adAccountMetaId: string): string {
  return adAccountMetaId.startsWith("act_") ? adAccountMetaId : `act_${adAccountMetaId}`;
}

export function withoutAccountPrefix(adAccountMetaId: string): string {
  return adAccountMetaId.startsWith("act_") ? adAccountMetaId.slice(4) : adAccountMetaId;
}

// account_status é um INTEIRO na resposta real da API (confirmado contra
// o schema do connector Airbyte, que o declara como integer — não a
// string que uma leitura superficial da documentação poderia sugerir).
// Tabela de códigos estável há anos; código não mapeado grava
// "UNKNOWN_<código>" em vez de ser descartado ou adivinhado
// (docs/DECISIONS.md Etapa D continuação, item 4).
const ACCOUNT_STATUS_CODES: Record<number, string> = {
  1: "ACTIVE",
  2: "DISABLED",
  3: "UNSETTLED",
  7: "PENDING_RISK_REVIEW",
  9: "IN_GRACE_PERIOD",
  100: "PENDING_CLOSURE",
  101: "CLOSED",
  201: "ANY_ACTIVE",
  202: "ANY_CLOSED",
};

export function normalizeAccountStatus(code: number): string {
  return ACCOUNT_STATUS_CODES[code] ?? `UNKNOWN_${code}`;
}

export interface RawAdAccount {
  id: string;
  account_id: string;
  name: string;
  currency: string;
  timezone_name: string;
  account_status: number;
}

export interface NormalizedAdAccount {
  metaAccountId: string;
  name: string;
  currency: string;
  timezone: string;
  status: string;
}

export function normalizeAdAccount(raw: RawAdAccount): NormalizedAdAccount {
  return {
    metaAccountId: withoutAccountPrefix(raw.account_id),
    name: raw.name,
    currency: raw.currency,
    timezone: raw.timezone_name,
    status: normalizeAccountStatus(raw.account_status),
  };
}

export interface RawCampaign {
  id: string;
  name: string;
  effective_status: string;
  objective?: string | null;
  created_time?: string | null;
  updated_time?: string | null;
}

export interface NormalizedCampaign {
  metaId: string;
  name: string;
  status: string;
  objective: string | null;
  metaCreatedTime: string | null;
  metaUpdatedTime: string | null;
}

export function normalizeCampaign(raw: RawCampaign): NormalizedCampaign {
  return {
    metaId: raw.id,
    name: raw.name,
    status: raw.effective_status,
    objective: raw.objective ?? null,
    metaCreatedTime: raw.created_time ?? null,
    metaUpdatedTime: raw.updated_time ?? null,
  };
}

export interface RawAdSetOrAd {
  id: string;
  name: string;
  effective_status: string;
  created_time?: string | null;
  updated_time?: string | null;
}

export type RawAdSet = RawAdSetOrAd & {
  campaign_id: string;
  optimization_goal?: string | null;
  destination_type?: string | null;
  promoted_object?: { custom_event_type?: string | null } | null;
};
export type RawAd = RawAdSetOrAd & { adset_id: string };

export interface NormalizedAdSetOrAd {
  metaId: string;
  name: string;
  status: string;
  metaCreatedTime: string | null;
  metaUpdatedTime: string | null;
}

export function normalizeAdSet(
  raw: RawAdSet,
): NormalizedAdSetOrAd & { metaCampaignId: string; optimizationGoal: string | null; destinationType: string | null; promotedCustomEvent: string | null } {
  return {
    ...normalizeAdOrAdSet(raw),
    metaCampaignId: raw.campaign_id,
    optimizationGoal: raw.optimization_goal ?? null,
    destinationType: raw.destination_type ?? null,
    promotedCustomEvent: raw.promoted_object?.custom_event_type ?? null,
  };
}

export function normalizeAd(raw: RawAd): NormalizedAdSetOrAd & { metaAdSetId: string } {
  return { ...normalizeAdOrAdSet(raw), metaAdSetId: raw.adset_id };
}

function normalizeAdOrAdSet(raw: RawAdSetOrAd): NormalizedAdSetOrAd {
  return {
    metaId: raw.id,
    name: raw.name,
    status: raw.effective_status,
    metaCreatedTime: raw.created_time ?? null,
    metaUpdatedTime: raw.updated_time ?? null,
  };
}

// Campos confirmados em source_facebook_marketing/schemas/ads_insights.json
// do connector Airbyte (docs/REFERENCES.md item 2) — nunca um campo
// inventado sem essa confirmação (CLAUDE.md §7).
export interface RawInsightRow {
  date_start: string;
  date_stop: string;
  account_currency: string;
  campaign_id?: string;
  adset_id?: string;
  ad_id?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  inline_link_clicks?: string;
  reach?: string;
  frequency?: string;
  actions?: GraphAction[];
  action_values?: GraphAction[];
}

export interface NormalizedMetricRow {
  date: string;
  currency: string;
  metaCampaignId: string | null;
  metaAdSetId: string | null;
  metaAdId: string | null;
  spend: number;
  impressions: number | null;
  clicks: number | null;
  linkClicks: number | null;
  reach: number | null;
  frequency: number | null;
  leads: number | null;
  conversationsStarted: number | null;
  purchases: number | null;
  conversionValue: number | null;
  addToCart: number | null;
}

// `spend` e `account_currency` são os únicos campos que a API sempre
// retorna (mesmo 0) — todo o resto é `null` quando ausente, nunca 0
// (docs/specs/03-meta-marketing.md §3).
export function normalizeInsightRow(raw: RawInsightRow): NormalizedMetricRow {
  return {
    date: raw.date_start,
    currency: raw.account_currency,
    metaCampaignId: raw.campaign_id ?? null,
    metaAdSetId: raw.adset_id ?? null,
    metaAdId: raw.ad_id ?? null,
    spend: Number(raw.spend ?? 0),
    impressions: raw.impressions != null ? Number(raw.impressions) : null,
    clicks: raw.clicks != null ? Number(raw.clicks) : null,
    linkClicks: raw.inline_link_clicks != null ? Number(raw.inline_link_clicks) : null,
    reach: raw.reach != null ? Number(raw.reach) : null,
    frequency: raw.frequency != null ? Number(raw.frequency) : null,
    leads: pickActionValue(raw.actions, LEAD_ACTION_TYPES),
    conversationsStarted: pickActionValue(raw.actions, CONVERSATION_ACTION_TYPES),
    purchases: pickActionValue(raw.actions, PURCHASE_ACTION_TYPES),
    conversionValue: pickActionValue(raw.action_values, PURCHASE_ACTION_TYPES),
    addToCart: pickActionValue(raw.actions, ADD_TO_CART_ACTION_TYPES),
  };
}

export const ENTITY_LEVEL_TO_TYPE: Record<string, MetricEntityType> = {
  account: "AD_ACCOUNT",
  campaign: "CAMPAIGN",
  adset: "AD_SET",
  ad: "AD",
};
