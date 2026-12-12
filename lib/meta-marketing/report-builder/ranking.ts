import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";
import type { AggregatedMetrics } from "@/lib/meta-marketing/types";
import type { RankingConfig, RankingCriterion } from "@/lib/meta-marketing/report-builder/types";

export interface RankableAd {
  id: string;
  name: string;
  status: string;
  metrics: AggregatedMetrics;
  conv?: import("@/lib/meta-marketing/results").ConversationStats | null;
}

// Valor de comparação de cada critério — sempre a partir de
// AggregatedMetrics/DerivedMetrics corretos (computeDerivedMetrics,
// nunca média de taxas), nunca aproximado. `null` significa "não
// calculável para este anúncio" (ex.: CPA sem compras) — tratado como
// "pior" na ordenação (vai para o fim), nunca como zero.
function criterionValue(criterion: RankingCriterion, metrics: AggregatedMetrics): number | null {
  const derived = computeDerivedMetrics(metrics);
  switch (criterion) {
    case "SPEND_DESC":
      return metrics.spend;
    case "IMPRESSIONS_DESC":
      return metrics.impressions;
    case "CLICKS_DESC":
      return metrics.clicks;
    case "CONVERSATIONS_DESC":
      return metrics.conversationsStarted;
    case "LEADS_DESC":
      return metrics.leads;
    case "PURCHASES_DESC":
      return metrics.purchases;
    case "CPA_ASC":
      return derived.cpa;
    case "CTR_DESC":
      return derived.ctr;
    case "CPC_ASC":
      return derived.cpc;
    case "ROAS_DESC":
      return derived.roas;
  }
}

const ASCENDING_CRITERIA = new Set<RankingCriterion>(["CPA_ASC", "CPC_ASC"]);

// Entidades elegíveis para o ranking SEMPRE o array completo recebido
// (já carregado server-side pela página via getAggregatedMetricsForEntities,
// em lotes seguros ≤ ENTITY_BATCH_SIZE — nunca truncado, mesmo com 1.000+
// anúncios, requisito explícito da ETAPA 4 §5/§10). Esta função é pura,
// síncrona e não faz I/O: só ordena/filtra o que já está em memória no
// servidor; nunca é chamada no client nem recebe o array bruto via props
// de um componente client (ver report-builder/README nos comentários de
// reports-section.tsx).
export function rankAds(
  ads: RankableAd[],
  config: RankingConfig,
  hasDeliveryInPeriod: (adId: string) => boolean,
): RankableAd[] {
  let eligible = ads;

  if (config.countMode === "ALL_ACTIVE") {
    eligible = eligible.filter((ad) => ad.status === "ACTIVE");
  } else if (config.countMode === "ALL_WITH_DELIVERY") {
    eligible = eligible.filter((ad) => hasDeliveryInPeriod(ad.id));
  } else if (config.countMode === "MANUAL") {
    const wanted = new Set(config.manualAdNames.map((name) => name.trim().toLowerCase()).filter(Boolean));
    eligible = eligible.filter((ad) => wanted.has(ad.name.trim().toLowerCase()));
  }

  if (config.minInvestment !== null) {
    eligible = eligible.filter((ad) => ad.metrics.spend >= config.minInvestment!);
  }
  if (config.minResults !== null) {
    // "Quantidade mínima de resultados" — resultado é sempre o indicador
    // de conversão principal disponível (conversas iniciadas, senão
    // leads, senão compras), nunca misturado entre naturezas diferentes
    // na mesma comparação (CLAUDE.md §7/§8).
    eligible = eligible.filter((ad) => {
      const result = ad.metrics.conversationsStarted ?? ad.metrics.leads ?? ad.metrics.purchases;
      return result !== null && result >= config.minResults!;
    });
  }

  const ascending = ASCENDING_CRITERIA.has(config.criterion);
  const sorted = [...eligible].sort((a, b) => {
    const valueA = criterionValue(config.criterion, a.metrics);
    const valueB = criterionValue(config.criterion, b.metrics);
    if (valueA === null && valueB === null) return 0;
    if (valueA === null) return 1; // não calculável vai para o fim
    if (valueB === null) return -1;
    return ascending ? valueA - valueB : valueB - valueA;
  });

  if (config.countMode === "TOP") {
    return sorted.slice(0, config.topCount);
  }
  return sorted;
}
