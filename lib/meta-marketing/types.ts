import type { Tables } from "@/types/database";

// Tipos de linha do banco (fundação — docs/specs/03-meta-marketing.md).
export type AdAccount = Tables<"ad_accounts">;
export type Campaign = Tables<"campaigns">;
export type AdSet = Tables<"ad_sets">;
export type Ad = Tables<"ads">;
export type AdMetricsDaily = Tables<"ad_metrics_daily">;
export type SyncLog = Tables<"sync_log">;
export type BudgetPeriod = Tables<"budget_periods">;

export type MetricEntityType = AdMetricsDaily["entity_type"];

// Uma métrica é `null` quando a API não disponibilizou o campo para a
// entidade/data (nunca tratado como 0) e `number` quando a API confirmou
// um valor, inclusive zero. Nenhuma aproximação: um consumidor que precisa
// de um número para exibir decide explicitamente o que fazer com `null`
// (ex.: "—", nunca "0") — docs/specs/03-meta-marketing.md §3.
export type Metric = number | null;

// Conjunto de métricas brutas de um período (já agregado), usado como
// entrada para os cálculos derivados em budget.ts. Reflete exatamente as
// colunas aditivas de ad_metrics_daily — reach/frequency (não aditivas)
// ficam de fora propositalmente: não há agregação correta genérica para
// elas neste nível (docs/DATABASE.md §"Fase 2").
export interface AggregatedMetrics {
  spend: number;
  impressions: Metric;
  clicks: Metric;
  leads: Metric;
  conversationsStarted: Metric;
  purchases: Metric;
  conversionValue: Metric;
  addToCart: Metric;
}

// Indicadores derivados — sempre calculados a partir do numerador/
// denominador corretos (nunca média de taxas já calculadas). `null`
// quando o denominador é `null`/ausente ou zero (divisão indefinida, não
// "0" — docs/specs/03-meta-marketing.md §3).
export interface DerivedMetrics {
  cpm: Metric;
  cpc: Metric;
  ctr: Metric;
  cpl: Metric;
  cpa: Metric;
  // Investimento ÷ conversas iniciadas (conversations.ts). Não substitui `cpa`.
  cpConversation: Metric;
  roas: Metric;
}

// Contrato mínimo de um futuro cliente HTTP da Marketing API — não
// implementado nesta sessão (sem app Meta for Developers configurado,
// docs/specs/03-meta-marketing.md §10). Existe só para o esqueleto de
// sincronização (sync.ts) poder ser escrito e testado contra um fake sem
// depender de uma implementação real. Os campos abaixo NÃO foram
// validados contra a documentação vigente da API — confirmar antes de
// implementar um cliente real.
export interface MetaMarketingClient {
  fetchDailyMetrics(input: {
    adAccountMetaId: string;
    since: string;
    until: string;
  }): Promise<MetaDailyMetricFetchResult[]>;
}

export interface MetaDailyMetricFetchResult {
  entityType: MetricEntityType;
  metaEntityId: string;
  date: string;
  currency: string;
  spend: number;
  impressions: Metric;
  reach: Metric;
  frequency: Metric;
  clicks: Metric;
  leads: Metric;
  conversationsStarted: Metric;
  purchases: Metric;
  conversionValue: Metric;
  addToCart: Metric;
}
