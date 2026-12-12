import type { AggregatedMetrics, Metric } from "@/lib/meta-marketing/types";

// "Resultado" de um conjunto = a métrica ligada à SUA meta de desempenho
// (optimization_goal), como no Gerenciador de Anúncios. Só mapeamos o que
// a integração armazena e identifica com segurança (action_types em
// action-types.ts); qualquer outra meta é UNSUPPORTED — nunca um fallback
// (ex.: compras) e nunca um nome de campanha como critério.
//
// Mapeamento (Graph API v24.0, campos optimization_goal/promoted_object):
//   CONVERSATIONS                            → conversas iniciadas
//   LEAD_GENERATION, QUALITY_LEAD            → leads
//   OFFSITE_CONVERSIONS/VALUE/ONSITE_CONVERSIONS
//       + promoted_object.custom_event_type PURCHASE → compras
//       + promoted_object.custom_event_type LEAD     → leads
//   demais (LINK_CLICKS, LANDING_PAGE_VIEWS, REACH, IMPRESSIONS,
//   POST_ENGAGEMENT, THRUPLAY…) → não suportado: exigem link_click /
//   landing_page_view (não armazenados) ou métricas não aditivas (reach).
//   goal ausente (ainda não sincronizado) → desconhecido; exceção legada:
//   objetivo da campanha MESSAGES → conversas.
export type ResultKind = "CONVERSATIONS" | "LEADS" | "PURCHASES";

export const RESULT_LABEL: Record<ResultKind, string> = {
  CONVERSATIONS: "Conversas iniciadas",
  LEADS: "Leads",
  PURCHASES: "Compras",
};

export type ResultResolution =
  | { status: "MAPPED"; kind: ResultKind }
  | { status: "UNSUPPORTED"; goal: string }
  | { status: "UNKNOWN" };

export interface AdSetClassification {
  optimizationGoal: string | null;
  destinationType: string | null;
  promotedCustomEvent: string | null;
  campaignObjective: string | null;
}

const CONVERSION_GOALS = new Set(["OFFSITE_CONVERSIONS", "VALUE", "ONSITE_CONVERSIONS"]);

// destinationType NÃO decide: um destino WhatsApp com meta LINK_CLICKS
// otimiza cliques, não conversas.
export function resolveAdSetResult(c: AdSetClassification): ResultResolution {
  const goal = c.optimizationGoal;
  if (goal === null) {
    return c.campaignObjective === "MESSAGES" ? { status: "MAPPED", kind: "CONVERSATIONS" } : { status: "UNKNOWN" };
  }
  if (goal === "CONVERSATIONS") return { status: "MAPPED", kind: "CONVERSATIONS" };
  if (goal === "LEAD_GENERATION" || goal === "QUALITY_LEAD") return { status: "MAPPED", kind: "LEADS" };
  if (CONVERSION_GOALS.has(goal)) {
    if (c.promotedCustomEvent === "PURCHASE") return { status: "MAPPED", kind: "PURCHASES" };
    if (c.promotedCustomEvent === "LEAD") return { status: "MAPPED", kind: "LEADS" };
  }
  return { status: "UNSUPPORTED", goal };
}

type ResultMetrics = Pick<AggregatedMetrics, "spend" | "conversationsStarted" | "leads" | "purchases">;

export function resultValue(kind: ResultKind, m: ResultMetrics): Metric {
  return kind === "CONVERSATIONS" ? m.conversationsStarted : kind === "LEADS" ? m.leads : m.purchases;
}

// null (nunca 0/NaN/Infinity) quando não calculável.
export function costPerResult(spend: number, results: Metric): Metric {
  if (results === null || results <= 0 || !Number.isFinite(spend) || !Number.isFinite(results)) return null;
  return spend / results;
}

export interface ResultUnit {
  resolution: ResultResolution;
  metrics: ResultMetrics;
}

export interface ResultConsolidation {
  kind: ResultKind;
  // Conjuntos elegíveis COM entrega (spend > 0 ou resultado confirmado).
  eligibleCount: number;
  withDataCount: number;
  unavailableCount: number; // elegíveis com investimento e métrica indisponível
  spendConsidered: number; // inclui zero confirmado
  spendExcluded: number; // elegíveis excluídos por indisponibilidade
  results: number;
  costPerResult: Metric;
  partial: boolean;
}

// Consolida UM tipo de resultado: Σ investimento ÷ Σ resultados dos
// conjuntos daquele tipo — nunca média de custos, nunca outro tipo de
// resultado. Opera num único nível (conjunto): quem chama não deve
// misturar campanhas e conjuntos do mesmo período (dupla contagem).
export function consolidateResultKind(units: ResultUnit[], kind: ResultKind): ResultConsolidation {
  let eligibleCount = 0;
  let withDataCount = 0;
  let spendConsidered = 0;
  let spendExcluded = 0;
  let results = 0;
  for (const unit of units) {
    if (unit.resolution.status !== "MAPPED" || unit.resolution.kind !== kind) continue;
    const value = resultValue(kind, unit.metrics);
    if (value === null && unit.metrics.spend <= 0) continue; // sem entrega
    eligibleCount += 1;
    if (value === null) {
      spendExcluded += unit.metrics.spend;
    } else {
      withDataCount += 1;
      spendConsidered += unit.metrics.spend;
      results += value;
    }
  }
  return {
    kind,
    eligibleCount,
    withDataCount,
    unavailableCount: eligibleCount - withDataCount,
    spendConsidered,
    spendExcluded,
    results,
    costPerResult: costPerResult(spendConsidered, withDataCount > 0 ? results : null),
    partial: eligibleCount > withDataCount,
  };
}

export interface ResultsSummary {
  groups: ResultConsolidation[]; // um por tipo presente — nunca somados entre si
  unsupported: { count: number; spend: number; goals: string[] };
  unknown: { count: number; spend: number };
}

const KINDS: ResultKind[] = ["CONVERSATIONS", "LEADS", "PURCHASES"];

export function summarizeResults(units: ResultUnit[]): ResultsSummary {
  const groups = KINDS.map((k) => consolidateResultKind(units, k)).filter((g) => g.eligibleCount > 0);
  const goals = new Set<string>();
  let uCount = 0;
  let uSpend = 0;
  let kCount = 0;
  let kSpend = 0;
  for (const unit of units) {
    if (unit.metrics.spend <= 0) continue;
    if (unit.resolution.status === "UNSUPPORTED") {
      uCount += 1;
      uSpend += unit.metrics.spend;
      goals.add(unit.resolution.goal);
    } else if (unit.resolution.status === "UNKNOWN") {
      kCount += 1;
      kSpend += unit.metrics.spend;
    }
  }
  return {
    groups,
    unsupported: { count: uCount, spend: uSpend, goals: [...goals].sort() },
    unknown: { count: kCount, spend: kSpend },
  };
}

// Resultado exibido numa linha (campanha, conjunto ou anúncio).
export type RowResult =
  | { state: "OK"; kind: ResultKind; label: string; count: number | null; cost: Metric; partial: boolean }
  | { state: "MIXED" }
  | { state: "UNSUPPORTED"; goal: string }
  | { state: "UNKNOWN" };

// Campanha: homogênea (um só tipo) mostra o resultado; conjuntos de
// naturezas distintas → MIXED (sem consolidado único).
export function describeResult(units: ResultUnit[]): RowResult {
  const summary = summarizeResults(units);
  const nonMapped = summary.unsupported.count + summary.unknown.count;
  if (summary.groups.length > 1 || (summary.groups.length === 1 && nonMapped > 0)) return { state: "MIXED" };
  if (summary.groups.length === 1) {
    const g = summary.groups[0];
    return {
      state: "OK",
      kind: g.kind,
      label: RESULT_LABEL[g.kind],
      count: g.withDataCount > 0 ? g.results : null,
      cost: g.costPerResult,
      partial: g.partial,
    };
  }
  const first = units.find((u) => u.resolution.status === "UNSUPPORTED");
  if (first && first.resolution.status === "UNSUPPORTED") return { state: "UNSUPPORTED", goal: first.resolution.goal };
  return { state: "UNKNOWN" };
}

// Parte "conversas" de uma linha: só o investimento/conversas dos conjuntos
// elegíveis (meta CONVERSATIONS) — null = não aplicável. `conversations`
// null = elegível mas métrica indisponível (≠ 0 confirmado).
export interface ConversationStats {
  spend: number;
  conversations: Metric;
}

export function conversationStatsForUnit(unit: ResultUnit): ConversationStats | null {
  if (unit.resolution.status !== "MAPPED" || unit.resolution.kind !== "CONVERSATIONS") return null;
  return { spend: unit.metrics.spend, conversations: unit.metrics.conversationsStarted };
}

export function conversationStatsForUnits(units: ResultUnit[]): ConversationStats | null {
  const c = consolidateResultKind(units, "CONVERSATIONS");
  if (c.eligibleCount === 0) return null;
  return { spend: c.spendConsidered, conversations: c.withDataCount > 0 ? c.results : null };
}
