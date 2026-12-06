import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { measurePerf } from "@/lib/observability/performance-logging";
import { sumAggregatedMetrics } from "@/lib/meta-marketing/budget";
import type {
  Ad,
  AdAccount,
  AdSet,
  AggregatedMetrics,
  BudgetPeriod,
  Campaign,
  MetricEntityType,
  SyncLog,
} from "@/lib/meta-marketing/types";

// Contas de anúncio da organização, mais recentes primeiro — usado no
// dashboard consolidado (docs/specs/03-meta-marketing.md §6). Sem
// paginação por enquanto: volume esperado é baixo (~8 clientes,
// tipicamente 1-2 contas cada) — CLAUDE.md §14, não otimizar
// prematuramente.
export async function listAdAccounts(): Promise<AdAccount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  // Contas removidas localmente (removeAdAccountLocally, Etapa 4 do
  // briefing) nunca aparecem aqui — não existe tela de "lixeira" para
  // elas (CLAUDE.md: "não criar funcionalidade de reset operacional,
  // central de limpeza ou lixeira global"); reaparecem automaticamente
  // só se forem descobertas de novo na Meta (importDiscoveredAdAccounts).
  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("organization_id", organizationId)
    .is("removed_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contas de anúncio.", error);
  }
  return data;
}

// Contas descobertas/importadas mas ainda sem cliente vinculado — usado
// na tela de configuração da integração para a ação "vincular a cliente"
// (docs/specs/03-meta-marketing.md §10).
export async function listUnlinkedAdAccounts(): Promise<AdAccount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("organization_id", organizationId)
    .is("client_id", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contas de anúncio não vinculadas.", error);
  }
  return data;
}

export async function getAdAccountById(adAccountId: string): Promise<AdAccount> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("id", adAccountId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar conta de anúncio.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

export async function listAdAccountsForClient(clientId: string): Promise<AdAccount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contas de anúncio do cliente.", error);
  }
  return data;
}

export async function listCampaignsForAccount(adAccountId: string): Promise<Campaign[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("ad_account_id", adAccountId)
    .order("name", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar campanhas.", error);
  }
  return data;
}

export async function listAdSetsForCampaign(campaignId: string): Promise<AdSet[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_sets")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("campaign_id", campaignId)
    .order("name", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar conjuntos de anúncios.", error);
  }
  return data;
}

export async function listAdsForAdSet(adSetId: string): Promise<Ad[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ads")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("ad_set_id", adSetId)
    .order("name", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar anúncios.", error);
  }
  return data;
}

export interface ListMetricsOptions {
  since: string;
  until: string;
}

// Linhas diárias cruas de ad_metrics_daily para uma entidade — quem
// chama decide como agregar (lib/meta-marketing/budget.ts:
// sumAggregatedMetrics nunca soma reach/frequency, CLAUDE.md §7).
export async function listMetricsForEntity(
  entityType: MetricEntityType,
  entityId: string,
  options: ListMetricsOptions,
) {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_metrics_daily")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .gte("date", options.since)
    .lte("date", options.until)
    .order("date", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar métricas.", error);
  }
  return data;
}

// Soma as linhas diárias de ad_metrics_daily de uma entidade no período em
// um único AggregatedMetrics (lib/meta-marketing/budget.ts decide a regra
// de soma — nunca reach/frequency, nunca aproxima ausência como zero,
// CLAUDE.md §7). Usado pelo dashboard individual (docs/specs/03-meta-marketing.md
// §6) para indicadores do período, comparação com período anterior e as
// tabelas de campanha/conjunto/anúncio.
// Mesma agregação de getAggregatedMetricsForEntity, mas para VÁRIAS
// entidades do mesmo tipo em uma única consulta (.in("entity_id", ...)),
// suportada pelo índice ad_metrics_daily_entity_type_entity_id_date_idx.
// Antes (auditoria de performance fase 2): o dashboard por cliente chamava
// getAggregatedMetricsForEntity uma vez por campanha, uma vez por conjunto
// e uma vez por anúncio — N consultas a ad_metrics_daily (uma por
// entidade), em paralelo mas ainda N round-trips. Retorna um Map por
// entityId para quem precisa do indicador agregado de cada uma.
// Auditoria de performance (fase 4, frente A): a versão anterior desta
// função (fase 2) buscava TODAS as linhas diárias cruas e somava em
// TypeScript — até entityIds.length × dias do período linhas (9.180 no
// cenário de referência), o que a fase 3 comprovou ser vulnerável a
// truncamento silencioso do PostgREST (db-max-rows). A correção da fase 3
// (count: "exact" + falha explícita) apenas detectava o problema e deixava
// o dashboard indisponível quando ocorria. Esta versão agrega direto no
// Postgres via RPC (get_aggregated_metrics_for_entities,
// supabase/migrations/20261211090000_...): o resultado tem no máximo 1
// linha por entityId pedido, eliminando o risco de truncamento na origem
// em vez de apenas detectá-lo, e reduzindo o volume de dados transferido.
// A RPC é SECURITY INVOKER — RLS de ad_metrics_daily continua se aplicando
// normalmente, como se a consulta fosse feita diretamente.
export async function getAggregatedMetricsForEntities(
  entityType: MetricEntityType,
  entityIds: string[],
  options: ListMetricsOptions,
): Promise<Map<string, AggregatedMetrics>> {
  if (entityIds.length === 0) return new Map();

  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await measurePerf("meta_marketing.getAggregatedMetricsForEntities", async () =>
    supabase.rpc("get_aggregated_metrics_for_entities", {
      p_organization_id: organizationId,
      p_entity_type: entityType,
      p_entity_ids: entityIds,
      p_since: options.since,
      p_until: options.until,
    }),
  );

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar métricas.", error);
  }

  // A RPC retorna no máximo 1 linha por entityId (LEFT JOIN a partir de
  // unnest), nunca mais linhas do que entityIds pedidos — mas, por
  // segurança, nunca confiar silenciosamente em menos linhas do que o
  // esperado: cada entityId ausente do retorno teria sido omitido pelo
  // PostgREST, o que esta RPC não deveria permitir (CLAUDE.md §7).
  const rowByEntityId = new Map(data.map((row) => [row.entity_id, row]));
  if (rowByEntityId.size < entityIds.length) {
    throw new AppError(
      "DATABASE_ERROR",
      `Resposta incompleta da agregação de métricas (${rowByEntityId.size} de ${entityIds.length} entidades) — verifique db-max-rows na configuração do EasyPanel.`,
    );
  }

  const result = new Map<string, AggregatedMetrics>();
  for (const entityId of entityIds) {
    const row = rowByEntityId.get(entityId);
    result.set(entityId, {
      spend: row?.spend ?? 0,
      impressions: row?.impressions ?? null,
      clicks: row?.clicks ?? null,
      leads: row?.leads ?? null,
      conversationsStarted: row?.conversations_started ?? null,
      purchases: row?.purchases ?? null,
      conversionValue: row?.conversion_value ?? null,
      addToCart: row?.add_to_cart ?? null,
    });
  }
  return result;
}

export async function getAggregatedMetricsForEntity(
  entityType: MetricEntityType,
  entityId: string,
  options: ListMetricsOptions,
): Promise<AggregatedMetrics> {
  const rows = await listMetricsForEntity(entityType, entityId, options);
  return sumAggregatedMetrics(
    rows.map((row) => ({
      spend: row.spend,
      impressions: row.impressions,
      clicks: row.clicks,
      leads: row.leads,
      conversationsStarted: row.conversations_started,
      purchases: row.purchases,
      conversionValue: row.conversion_value,
      addToCart: row.add_to_cart,
    })),
  );
}

export async function listSyncLogForAccount(adAccountId: string, limit = 10): Promise<SyncLog[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("sync_log")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("ad_account_id", adAccountId)
    .order("started_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar histórico de sincronização.", error);
  }
  return data;
}

export interface ListBudgetPeriodsOptions {
  status?: BudgetPeriod["status"];
  clientId?: string;
}

export async function listBudgetPeriods(
  options: ListBudgetPeriodsOptions = {},
): Promise<BudgetPeriod[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  let query = supabase
    .from("budget_periods")
    .select("*")
    .eq("organization_id", organizationId)
    .order("starts_at", { ascending: false });

  if (options.status) {
    query = query.eq("status", options.status);
  }
  if (options.clientId) {
    query = query.eq("client_id", options.clientId);
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar períodos de verba.", error);
  }
  return data;
}

export type OptimizationLog = import("@/types/database").Tables<"optimization_logs">;

export interface OptimizationLogWithResponsible extends OptimizationLog {
  responsibleName: string | null;
}

// Junta responsible_profile_id com profiles.name em TypeScript (duas
// consultas), não via embed do PostgREST — mesmo padrão já usado em
// listAllAdAccountsDueForSync (lib/meta-marketing/sync.ts) para juntar
// organizations.timezone, evitando depender de tipos de embed gerados
// contra uma instância Supabase real que esta sessão não tem.
// responsibleName null só pode significar "profile removido depois do
// registro" (a coluna é NOT NULL) — nunca "sem responsável".
export async function listOptimizationLogsForClient(clientId: string): Promise<OptimizationLogWithResponsible[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("optimization_logs")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .order("occurred_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar histórico de otimizações.", error);
  }
  if (data.length === 0) return [];

  const profileIds = Array.from(new Set(data.map((log) => log.responsible_profile_id)));
  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, name")
    .in("id", profileIds);
  if (profilesError) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar responsáveis pelo histórico de otimizações.",
      profilesError,
    );
  }
  const nameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.name]));

  return data.map((log) => ({ ...log, responsibleName: nameById.get(log.responsible_profile_id) ?? null }));
}

export async function listAdAccountIdsForBudgetPeriod(budgetPeriodId: string): Promise<string[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("budget_period_accounts")
    .select("ad_account_id")
    .eq("organization_id", organizationId)
    .eq("budget_period_id", budgetPeriodId);

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contas do período de verba.", error);
  }
  return (data ?? []).map((row) => row.ad_account_id);
}
