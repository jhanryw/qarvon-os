import type { Alert } from "@/lib/meta-marketing/alerts";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { measurePerf } from "@/lib/observability/performance-logging";
import { createCorrelationId } from "@/lib/meta-marketing/observability";
import { sumAggregatedMetrics } from "@/lib/meta-marketing/budget";
import type { Database } from "@/types/database";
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

// Série diária de VÁRIAS contas (dashboard consolidado de tráfego pago,
// briefing §9 revisado — docs/UX_AUDIT.md) — uma chamada por conta
// (≤365 linhas cada, sem risco de truncamento), nunca um único
// .in("entity_id", accountIds): isso multiplicaria o risco do hotfix P0
// (contas × dias pode superar db-max-rows do mesmo jeito que muitas
// entidades superava), e nunca carrega métricas de campanha/conjunto/
// anúncio aqui — só a série da própria conta, suficiente para o gráfico
// consolidado.
export async function listDailyMetricsForAccounts(
  accountIds: string[],
  options: ListMetricsOptions,
): Promise<Map<string, Awaited<ReturnType<typeof listMetricsForEntity>>>> {
  const entries = await Promise.all(
    accountIds.map(async (accountId) => [accountId, await listMetricsForEntity("AD_ACCOUNT", accountId, options)] as const),
  );
  return new Map(entries);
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
//
// Hotfix P0 (bug confirmado em produção, digest "3164626847"): a RPC
// reduz o resultado a no máximo 1 linha por entidade pedida, mas essa
// resposta ainda passa pelo PostgREST como qualquer consulta — uma conta
// com 1.158 entidades gera 1.158 linhas de retorno, que o PostgREST
// trunca em 1.000 quando db-max-rows=1000 está configurado (exatamente o
// mesmo mecanismo que afetava as linhas cruas antes da RPC, só que agora
// no nível de "1 linha por entidade" em vez de "1 linha por dia por
// entidade"). O número de entidades de uma conta não tem limite superior
// natural (ao contrário dos dias de um período, sempre ≤ 365) — por
// isso processamos entityIds em lotes, nunca em uma única chamada.
const ENTITY_BATCH_SIZE = 300;

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

export async function getAggregatedMetricsForEntities(
  entityType: MetricEntityType,
  entityIds: string[],
  options: ListMetricsOptions,
): Promise<Map<string, AggregatedMetrics>> {
  if (entityIds.length === 0) return new Map();

  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const batches = chunk(entityIds, ENTITY_BATCH_SIZE);
  type AggregatedMetricsRpcRow =
    Database["public"]["Functions"]["get_aggregated_metrics_for_entities"]["Returns"][number];
  const rowByEntityId = new Map<string, AggregatedMetricsRpcRow>();

  await measurePerf("meta_marketing.getAggregatedMetricsForEntities", async () => {
    for (const batch of batches) {
      const { data, error } = await supabase.rpc("get_aggregated_metrics_for_entities", {
        p_organization_id: organizationId,
        p_entity_type: entityType,
        p_entity_ids: batch,
        p_since: options.since,
        p_until: options.until,
      });

      if (error) {
        throw new AppError("DATABASE_ERROR", "Falha ao consultar métricas.", error, createCorrelationId());
      }

      // A RPC retorna no máximo 1 linha por entityId DO LOTE (LEFT JOIN a
      // partir de unnest) — nunca mais linhas do que o lote pedido. Cada
      // lote é mantido bem abaixo de qualquer db-max-rows plausível
      // justamente para que a verificação abaixo nunca dispare em uso
      // normal; se disparar mesmo assim, é sinal de um db-max-rows
      // configurado abaixo de ENTITY_BATCH_SIZE — falhar alto, nunca
      // aproximar (CLAUDE.md §7).
      if (data.length < batch.length) {
        throw new AppError(
          "DATABASE_ERROR",
          `Resposta incompleta da agregação de métricas (${data.length} de ${batch.length} entidades neste lote) — verifique db-max-rows na configuração do EasyPanel (deve ser maior que ${ENTITY_BATCH_SIZE}).`,
          undefined,
          createCorrelationId(),
        );
      }
      for (const row of data) {
        rowByEntityId.set(row.entity_id, row);
      }
    }
  });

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

export interface ReportTemplate {
  id: string;
  ad_account_id: string | null;
  name: string;
  config: Record<string, unknown>;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

// Modelos elegíveis para uma conta: os específicos dela + os globais
// (ad_account_id null) — nunca modelos de OUTRAS contas específicas.
// Ordenado por padrão primeiro (is_default desc) para a UI já destacar
// qual é o modelo padrão da conta sem lógica extra no client.
export async function listReportTemplatesForAccount(adAccountId: string): Promise<ReportTemplate[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("report_templates")
    .select("*")
    .eq("organization_id", organizationId)
    .or(`ad_account_id.eq.${adAccountId},ad_account_id.is.null`)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar modelos de relatório.", error);
  }
  return (data ?? []) as ReportTemplate[];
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

export interface AdSetClassificationRow {
  id: string;
  ad_account_id: string;
  campaign_id: string;
  optimization_goal: string | null;
  destination_type: string | null;
  promoted_custom_event_type: string | null;
  campaign_objective: string | null;
}

// Conjuntos (com objetivo da campanha) de várias contas — usado pelo
// dashboard consolidado. Sempre filtrado por organização (além do RLS) e
// paginado: o db-max-rows do PostgREST trunca respostas silenciosamente
// (hotfix P0), então nunca confiamos numa única página.
export async function listAdSetClassificationsForAccounts(accountIds: string[]): Promise<AdSetClassificationRow[]> {
  if (accountIds.length === 0) return [];
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const PAGE = 500;

  const objectiveByCampaign = new Map<string, string | null>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("campaigns")
      .select("id, objective")
      .eq("organization_id", organizationId)
      .in("ad_account_id", accountIds)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar campanhas.", error);
    for (const c of data) objectiveByCampaign.set(c.id, c.objective);
    if (data.length < PAGE) break;
  }

  const rows: AdSetClassificationRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("ad_sets")
      .select("id, ad_account_id, campaign_id, optimization_goal, destination_type, promoted_custom_event_type")
      .eq("organization_id", organizationId)
      .in("ad_account_id", accountIds)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar conjuntos de anúncios.", error);
    for (const a of data) rows.push({ ...a, campaign_objective: objectiveByCampaign.get(a.campaign_id) ?? null });
    if (data.length < PAGE) break;
  }
  return rows;
}

// Alertas ativos gravados pelo job (lib/meta-marketing/alert-evaluation.ts).
export async function listActiveAlertsForClient(clientId: string): Promise<Alert[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("meta_marketing_alerts")
    .select("type, context_key, severity, message")
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .is("resolved_at", null)
    .order("first_seen_at", { ascending: false });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar alertas.", error);
  return (data ?? []).map((row) => ({
    type: row.type as Alert["type"],
    severity: row.severity as Alert["severity"],
    message: row.message,
    contextKey: row.context_key,
  }));
}
