import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeFunding } from "@/lib/ad-budget/meta";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getMetaMarketingClientForOrganization } from "@/lib/meta-marketing/integration";
import { toAppError } from "@/lib/meta-marketing/errors";
import { createCorrelationId, logMetaMarketingFailure } from "@/lib/meta-marketing/observability";
import { MetaMarketingClient } from "@/lib/meta-marketing/client";
import {
  normalizeAd,
  normalizeAdSet,
  normalizeCampaign,
  normalizeInsightRow,
  type NormalizedMetricRow,
} from "@/lib/meta-marketing/normalize";
import type { AdAccount, MetricEntityType, SyncLog } from "@/lib/meta-marketing/types";

// createAdminClient() aqui é obrigatório e correto, pelo mesmo motivo
// documentado em lib/integrations/meta/dispatch.ts: campaigns/ad_sets/ads/
// ad_metrics_daily/sync_log só têm política RLS de SELECT para
// "authenticated" (migration 20261204101200) — todo INSERT/UPDATE/UPSERT
// deste módulo seria rejeitado pelo Postgres sob RLS real com o client de
// sessão. Isolamento por organização continua garantido manualmente: toda
// função abaixo recebe organizationId de uma fonte confiável
// (getTenantContext() nos pontos de entrada chamados interativamente) e
// filtra toda query por ele explicitamente — nunca confiado vindo do
// client sem essa filtragem (CLAUDE.md §4/§5).
type SupabaseServerClient = ReturnType<typeof createAdminClient>;

// Toda falha de persistência deste módulo passa por aqui — gera e anexa
// um correlationId e registra o log estruturado ANTES de lançar a
// AppError, para que a mensagem exibida na UI (lib/.../actions.ts,
// `ref: <correlationId>`) sempre tenha como ser cruzada com uma linha
// `[meta-marketing:error]` no servidor (etapa 2 do pedido do
// proprietário — nunca mais um DATABASE_ERROR sem rastro).
function dbFail(operation: string, message: string, cause: unknown): never {
  const correlationId = createCorrelationId();
  const pgCode = (cause as { code?: string } | null)?.code ?? null;
  logMetaMarketingFailure({
    correlationId,
    stage: "persistence",
    operation,
    category: "persistence",
    pgCode,
    rawMessage: (cause as { message?: string } | null)?.message ?? String(cause),
    cause,
  });
  throw new AppError("DATABASE_ERROR", message, cause, correlationId);
}

// Esqueleto de sincronização (docs/specs/03-meta-marketing.md §4).
//
// Lock de concorrência: o índice único parcial
// `sync_log_one_running_per_ad_account` (migration 20261204101000) é a
// garantia real contra duas sincronizações simultâneas da mesma conta —
// a verificação abaixo só existe para devolver um erro amigável em vez de
// deixar a constraint do banco estourar como DATABASE_ERROR genérico.
const UNIQUE_VIOLATION = "23505";

// Recuperação de lock travado (auditoria — docs/DECISIONS.md): sem isso,
// um processo interrompido de forma anormal (crash, OOM, restart de
// deploy) no meio de uma sincronização deixa a linha RUNNING para sempre,
// bloqueando toda sincronização futura daquela conta (manual ou agendada)
// até uma intervenção manual no banco. Nenhuma sincronização real desta
// fundação deveria levar perto disso — limite generoso, não um timeout de
// execução normal.
export const STALE_SYNC_LOCK_TIMEOUT_MINUTES = 30;

// Janela de atribuição: a cada sync incremental, resincroniza os últimos N
// dias já sincronizados (não só o dia seguinte ao último) porque dados de
// atribuição do Meta podem mudar retroativamente (docs/DECISIONS.md Etapa
// D continuação, item 8 — mesmo valor usado pelo connector Airbyte).
export const ATTRIBUTION_LOOKBACK_DAYS = 28;
// Limite de retenção de insights da própria API (~37 meses) e tamanho de
// janela por chamada na importação histórica (docs/DECISIONS.md item 7).
export const INSIGHTS_RETENTION_DAYS = 1123;
export const HISTORICAL_CHUNK_DAYS = 90;

// organizationId/organizationTimezone já resolvidos, vindos de uma fonte
// confiável. Dois chamadores existem: o caminho interativo (nenhum
// `trusted` passado — resolve da sessão via getTenantContext) e o
// endpoint de sincronização agendada (app/api/jobs/meta-marketing-sync),
// que não tem sessão de usuário e já varreu as contas de TODAS as
// organizações — nesse caso, `trusted` vem do próprio registro de
// ad_accounts/organizations lido com o admin client, nunca de um valor
// enviado na requisição HTTP (a requisição só carrega o segredo do job).
export interface TrustedSyncContext {
  organizationId: string;
  organizationTimezone: string;
}

async function resolveSyncContext(trusted?: TrustedSyncContext): Promise<TrustedSyncContext> {
  if (trusted) return trusted;
  const { organizationId, organization } = await getTenantContext();
  return { organizationId, organizationTimezone: organization.timezone };
}

async function assertAdAccountUsable(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
): Promise<AdAccount> {
  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("id", adAccountId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) {
    dbFail("assertAdAccountUsable", "Falha ao consultar conta de anúncio.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

// Marca como FAILED qualquer linha RUNNING desta conta mais antiga que
// `STALE_SYNC_LOCK_TIMEOUT_MINUTES` — nunca toca uma linha RUNNING
// recente (isso continua sendo um lock válido, rejeitado normalmente pela
// constraint única). Seguro sob concorrência: duas chamadas resolvendo a
// mesma linha travada fazem o mesmo UPDATE idempotente; só uma delas
// consegue inserir a nova linha RUNNING depois (a constraint única
// decide, não esta função).
async function releaseStaleRunningLock(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
): Promise<void> {
  const staleThreshold = new Date(Date.now() - STALE_SYNC_LOCK_TIMEOUT_MINUTES * 60_000).toISOString();

  const { error } = await supabase
    .from("sync_log")
    .update({
      status: "FAILED",
      finished_at: new Date().toISOString(),
      error: `Sincronização interrompida inesperadamente (sem conclusão após ${STALE_SYNC_LOCK_TIMEOUT_MINUTES} minutos) — lock liberado automaticamente.`,
    })
    .eq("organization_id", organizationId)
    .eq("ad_account_id", adAccountId)
    .eq("status", "RUNNING")
    .lt("started_at", staleThreshold);

  if (error) {
    dbFail("releaseStaleRunningLock", "Falha ao tentar liberar lock de sincronização expirado.", error);
  }
}

export async function startSync(adAccountId: string, trusted?: TrustedSyncContext): Promise<SyncLog> {
  const { organizationId } = await resolveSyncContext(trusted);
  const supabase = createAdminClient();

  await assertAdAccountUsable(supabase, organizationId, adAccountId);
  await releaseStaleRunningLock(supabase, organizationId, adAccountId);

  const { data, error } = await supabase
    .from("sync_log")
    .insert({
      organization_id: organizationId,
      ad_account_id: adAccountId,
      status: "RUNNING",
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new AppError(
        "SYNC_ALREADY_RUNNING",
        "Já existe uma sincronização em andamento para esta conta.",
        error,
      );
    }
    dbFail("startSync", "Falha ao iniciar sincronização.", error);
  }
  return data;
}

export type FinishSyncInput = { status: "SUCCESS" } | { status: "FAILED"; error: string };

export async function finishSync(
  syncLogId: string,
  input: FinishSyncInput,
  trusted?: TrustedSyncContext,
): Promise<SyncLog> {
  const { organizationId } = await resolveSyncContext(trusted);
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("sync_log")
    .update({
      status: input.status,
      finished_at: new Date().toISOString(),
      error: input.status === "FAILED" ? input.error : null,
    })
    .eq("id", syncLogId)
    .eq("organization_id", organizationId)
    .eq("status", "RUNNING")
    .select("*")
    .maybeSingle();

  if (error) {
    dbFail("finishSync", "Falha ao concluir sincronização.", error);
  }
  if (!data) {
    throw new AppError(
      "NOT_FOUND",
      "Sincronização não encontrada ou já concluída.",
    );
  }
  return data;
}

// --- Sincronização de entidades (campanhas/conjuntos/anúncios) ---------

// Upsert idempotente por `(organization_id, meta_id)` — nunca duplica uma
// campanha já importada, nunca sobrescreve o `id` interno (as FKs
// compostas de campaigns/ad_sets/ads/ad_metrics_daily dependem dele ser
// estável entre sincronizações).
async function upsertCampaigns(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
  client: MetaMarketingClient,
  adAccountMetaId: string,
): Promise<Map<string, string>> {
  const raw = await client.listCampaigns(adAccountMetaId);
  const rows = raw.map(normalizeCampaign).map((c) => ({
    organization_id: organizationId,
    ad_account_id: adAccountId,
    meta_id: c.metaId,
    name: c.name,
    status: c.status,
    objective: c.objective,
    meta_created_time: c.metaCreatedTime,
    meta_updated_time: c.metaUpdatedTime,
  }));
  if (rows.length === 0) return new Map();

  const { data, error } = await supabase
    .from("campaigns")
    .upsert(rows, { onConflict: "organization_id,meta_id" })
    .select("id, meta_id");
  if (error) {
    dbFail("upsertCampaigns", "Falha ao sincronizar campanhas.", error);
  }
  return new Map((data ?? []).map((row) => [row.meta_id, row.id]));
}

async function upsertAdSets(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
  client: MetaMarketingClient,
  adAccountMetaId: string,
  campaignIdByMetaId: Map<string, string>,
): Promise<Map<string, string>> {
  const raw = await client.listAdSets(adAccountMetaId);
  const rows = raw
    .map(normalizeAdSet)
    .filter((adSet) => {
      // Um ad set cuja campanha não foi sincronizada (ex.: resposta
      // parcial, campanha arquivada fora do filtro) é ignorado nesta
      // passada, nunca gravado com campaign_id inconsistente — fica para
      // a próxima sincronização, quando a campanha existir.
      return campaignIdByMetaId.has(adSet.metaCampaignId);
    })
    .map((adSet) => ({
      organization_id: organizationId,
      ad_account_id: adAccountId,
      campaign_id: campaignIdByMetaId.get(adSet.metaCampaignId)!,
      meta_id: adSet.metaId,
      name: adSet.name,
      status: adSet.status,
      optimization_goal: adSet.optimizationGoal,
      destination_type: adSet.destinationType,
      promoted_custom_event_type: adSet.promotedCustomEvent,
      meta_created_time: adSet.metaCreatedTime,
      meta_updated_time: adSet.metaUpdatedTime,
    }));
  if (rows.length === 0) return new Map();

  const { data, error } = await supabase
    .from("ad_sets")
    .upsert(rows, { onConflict: "organization_id,meta_id" })
    .select("id, meta_id");
  if (error) {
    dbFail("upsertAdSets", "Falha ao sincronizar conjuntos de anúncios.", error);
  }
  return new Map((data ?? []).map((row) => [row.meta_id, row.id]));
}

async function upsertAds(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
  client: MetaMarketingClient,
  adAccountMetaId: string,
  adSetIdByMetaId: Map<string, string>,
): Promise<void> {
  const raw = await client.listAds(adAccountMetaId);
  const rows = raw
    .map(normalizeAd)
    .filter((ad) => adSetIdByMetaId.has(ad.metaAdSetId))
    .map((ad) => ({
      organization_id: organizationId,
      ad_account_id: adAccountId,
      ad_set_id: adSetIdByMetaId.get(ad.metaAdSetId)!,
      meta_id: ad.metaId,
      name: ad.name,
      status: ad.status,
      meta_created_time: ad.metaCreatedTime,
      meta_updated_time: ad.metaUpdatedTime,
    }));
  if (rows.length === 0) return;

  const { error } = await supabase.from("ads").upsert(rows, { onConflict: "organization_id,meta_id" });
  if (error) {
    dbFail("upsertAds", "Falha ao sincronizar anúncios.", error);
  }
}

// Sincroniza a hierarquia (campanhas → conjuntos → anúncios) de uma conta
// — sempre antes das métricas, para que ad_metrics_daily.entity_id tenha
// uma entidade correspondente já gravada.
export async function syncAdAccountEntities(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccount: AdAccount,
  client: MetaMarketingClient,
): Promise<void> {
  const campaignIdByMetaId = await upsertCampaigns(supabase, organizationId, adAccount.id, client, adAccount.meta_account_id);
  const adSetIdByMetaId = await upsertAdSets(
    supabase,
    organizationId,
    adAccount.id,
    client,
    adAccount.meta_account_id,
    campaignIdByMetaId,
  );
  await upsertAds(supabase, organizationId, adAccount.id, client, adAccount.meta_account_id, adSetIdByMetaId);
}

// --- Sincronização de métricas diárias ---------------------------------

function entityIdForRow(
  entityType: MetricEntityType,
  row: NormalizedMetricRow,
  adAccountId: string,
  campaignIdByMetaId: Map<string, string>,
  adSetIdByMetaId: Map<string, string>,
  adIdByMetaId: Map<string, string>,
): string | null {
  switch (entityType) {
    case "AD_ACCOUNT":
      return adAccountId;
    case "CAMPAIGN":
      return row.metaCampaignId ? (campaignIdByMetaId.get(row.metaCampaignId) ?? null) : null;
    case "AD_SET":
      return row.metaAdSetId ? (adSetIdByMetaId.get(row.metaAdSetId) ?? null) : null;
    case "AD":
      return row.metaAdId ? (adIdByMetaId.get(row.metaAdId) ?? null) : null;
    default:
      return null;
  }
}

async function metaIdMap(
  supabase: SupabaseServerClient,
  table: "campaigns" | "ad_sets" | "ads",
  organizationId: string,
  adAccountId: string,
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from(table)
    .select("id, meta_id")
    .eq("organization_id", organizationId)
    .eq("ad_account_id", adAccountId);
  if (error) {
    dbFail("metaIdMap", `Falha ao consultar ${table} para sincronização de métricas.`, error);
  }
  return new Map((data ?? []).map((row) => [row.meta_id, row.id]));
}

const LEVELS: { level: "account" | "campaign" | "adset" | "ad"; entityType: MetricEntityType }[] = [
  { level: "account", entityType: "AD_ACCOUNT" },
  { level: "campaign", entityType: "CAMPAIGN" },
  { level: "adset", entityType: "AD_SET" },
  { level: "ad", entityType: "AD" },
];

// Busca e grava (upsert idempotente) as métricas diárias de todos os
// níveis da hierarquia para o intervalo [since, until]. Linhas cuja
// entidade ainda não existe localmente (não sincronizada nesta passada)
// são ignoradas — nunca gravadas com entity_id inconsistente.
export async function syncAdAccountMetrics(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccount: AdAccount,
  client: MetaMarketingClient,
  since: string,
  until: string,
): Promise<void> {
  const [campaignIdByMetaId, adSetIdByMetaId, adIdByMetaId] = await Promise.all([
    metaIdMap(supabase, "campaigns", organizationId, adAccount.id),
    metaIdMap(supabase, "ad_sets", organizationId, adAccount.id),
    metaIdMap(supabase, "ads", organizationId, adAccount.id),
  ]);

  // Falha em um nível não descarta os demais: o que já foi gravado fica, e o erro é levantado no fim.
  const failedLevels: string[] = [];
  let lastError: unknown = null;
  for (const { level, entityType } of LEVELS) {
    let raw;
    try {
      raw = await client.getInsights({ adAccountMetaId: adAccount.meta_account_id, level, since, until });
    } catch (error) {
      failedLevels.push(level);
      lastError = error;
      continue;
    }
    const rows = raw
      .map(normalizeInsightRow)
      .map((row) => ({
        row,
        entityId: entityIdForRow(entityType, row, adAccount.id, campaignIdByMetaId, adSetIdByMetaId, adIdByMetaId),
      }))
      .filter((item): item is { row: NormalizedMetricRow; entityId: string } => item.entityId !== null)
      .map(({ row, entityId }) => ({
        organization_id: organizationId,
        ad_account_id: adAccount.id,
        entity_type: entityType,
        entity_id: entityId,
        date: row.date,
        currency: row.currency,
        spend: row.spend,
        impressions: row.impressions,
        clicks: row.clicks,
        reach: row.reach,
        frequency: row.frequency,
        leads: row.leads,
        conversations_started: row.conversationsStarted,
        purchases: row.purchases,
        conversion_value: row.conversionValue,
        add_to_cart: row.addToCart,
        synced_at: new Date().toISOString(),
      }));

    if (rows.length === 0) continue;

    const { error } = await supabase
      .from("ad_metrics_daily")
      .upsert(rows, { onConflict: "organization_id,entity_type,entity_id,date" });
    if (error) {
      dbFail("syncAdAccountMetrics", `Falha ao sincronizar métricas (nível ${level}).`, error);
    }
  }
  if (failedLevels.length > 0) {
    if (failedLevels.length === LEVELS.length) throw lastError;
    throw new AppError("META_API_ERROR", `Sincronização parcial: falhou nos níveis ${failedLevels.join(", ")}; os demais foram gravados.`);
  }
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

// Progresso da importação histórica (chunks_total/chunks_completed) —
// gravado na MESMA linha de sync_log a cada chunk concluído, para que a
// UI acompanhe por polling enquanto a Server Action ainda está em
// execução (ela só retorna quando TODOS os chunks terminam). Ver
// migration 20261204120000.
async function updateHistoricalImportProgress(
  supabase: SupabaseServerClient,
  syncLogId: string,
  progress: { chunksTotal: number; chunksCompleted: number },
): Promise<void> {
  const { error } = await supabase
    .from("sync_log")
    .update({ chunks_total: progress.chunksTotal, chunks_completed: progress.chunksCompleted })
    .eq("id", syncLogId);
  if (error) {
    dbFail("updateHistoricalImportProgress", "Falha ao atualizar progresso da importação histórica.", error);
  }
}

async function touchLastSyncedAt(
  supabase: SupabaseServerClient,
  organizationId: string,
  adAccountId: string,
): Promise<void> {
  const { error } = await supabase
    .from("ad_accounts")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", adAccountId)
    .eq("organization_id", organizationId);
  if (error) {
    dbFail("touchLastSyncedAt", "Falha ao atualizar last_synced_at.", error);
  }
}

// Verba da conta (Incremento 3): limite de gastos e tipo de pagamento. Falha aqui nunca
// reprova a sincronização de métricas; o dado antigo expira pela data.
async function syncAccountFunding(supabase: SupabaseServerClient, organizationId: string, adAccount: AdAccount, client: MetaMarketingClient) {
  try {
    const raw = await client.getAccountFunding(adAccount.meta_account_id);
    const { error } = await supabase.from("ad_budget_api_snapshots").upsert(
      { ad_account_id: adAccount.id, organization_id: organizationId, ...normalizeFunding(raw, adAccount.currency), synced_at: new Date().toISOString() },
      { onConflict: "ad_account_id" },
    );
    if (error) console.error("sync: falha ao gravar verba da conta", error.code);
  } catch (error) {
    console.error("sync: falha ao consultar verba da conta", error instanceof Error ? error.message : "erro");
  }
}

// A solicitação manual só é baixada quando a execução TERMINA (SUCCESS ou FAILED registrado) e só se foi feita antes
// do início desta execução: se o processo morrer no meio, o marcador permanece e o job refaz; um novo pedido feito
// durante a execução também permanece.
async function clearSyncRequest(supabase: SupabaseServerClient, organizationId: string, adAccountId: string, startedAt: string): Promise<void> {
  const { error } = await supabase.from("ad_accounts").update({ sync_requested_at: null }).eq("id", adAccountId).eq("organization_id", organizationId).lte("sync_requested_at", startedAt);
  if (error) console.error("sync: falha ao baixar a solicitação manual", error.code);
}

// Orquestra uma sincronização incremental completa: entidades + métricas
// desde a última sincronização (recuando ATTRIBUTION_LOOKBACK_DAYS),
// sempre dentro de um startSync/finishSync (lock de concorrência +
// histórico auditável). Nunca lança: qualquer falha fica registrada em
// sync_log como FAILED, nunca propagada como exceção não tratada — quem
// chamou decide se trata isso como erro de UI ou só exibe o histórico.
export async function runIncrementalSync(adAccountId: string, trusted?: TrustedSyncContext): Promise<SyncLog> {
  const context = await resolveSyncContext(trusted);
  const { organizationId, organizationTimezone } = context;
  const supabase = createAdminClient();

  const syncLog = await startSync(adAccountId, context);
  try {
    const adAccount = await assertAdAccountUsable(supabase, organizationId, adAccountId);
    const client = await getMetaMarketingClientForOrganization(organizationId);

    await syncAdAccountEntities(supabase, organizationId, adAccount, client);

    // "Hoje" no fuso da organização (CLAUDE.md §8), nunca no fuso do
    // servidor — ver lib/meta-marketing/dates.ts.
    const today = dateInTimezone(organizationTimezone);
    const lastSynced = adAccount.last_synced_at
      ? dateInTimezone(organizationTimezone, new Date(adAccount.last_synced_at))
      : today;
    // Janela por execução limitada a 90 dias (cada passada fica leve). Se a conta ficou parada por mais tempo, a
    // recuperação é em lotes: grava a janela mais antiga, avança last_synced_at só até o fim dela e a próxima
    // execução (job) continua dali — sem lacuna permanente.
    const since = addDays(lastSynced, -ATTRIBUTION_LOOKBACK_DAYS);
    const windowEnd = addDays(since, HISTORICAL_CHUNK_DAYS) < today ? addDays(since, HISTORICAL_CHUNK_DAYS) : today;
    await syncAdAccountMetrics(supabase, organizationId, adAccount, client, since, windowEnd);

    await syncAccountFunding(supabase, organizationId, adAccount, client);
    if (windowEnd < today) {
      // recuperação em andamento: o próximo `since` será windowEnd (= marcador − lookback)
      const marker = new Date(`${addDays(windowEnd, ATTRIBUTION_LOOKBACK_DAYS)}T12:00:00Z`).toISOString();
      const { error: markerError } = await supabase.from("ad_accounts").update({ last_synced_at: marker }).eq("id", adAccountId).eq("organization_id", organizationId);
      if (markerError) dbFail("runIncrementalSync", "Falha ao registrar o avanço da recuperação.", markerError);
    } else {
      await touchLastSyncedAt(supabase, organizationId, adAccountId);
    }

    const finished = await finishSync(syncLog.id, { status: "SUCCESS" }, context);
    await clearSyncRequest(supabase, organizationId, adAccountId, syncLog.started_at);
    return finished;
  } catch (error) {
    const appError = error instanceof AppError ? error : toAppError(error, "Falha desconhecida na sincronização.");
    const finished = await finishSync(syncLog.id, { status: "FAILED", error: appError.message }, context);
    await clearSyncRequest(supabase, organizationId, adAccountId, syncLog.started_at);
    return finished;
  }
}

// Importação histórica, dividida em janelas de HISTORICAL_CHUNK_DAYS para
// manter cada resposta pequena (docs/DECISIONS.md item 7). Resiliente a
// interrupção: cada chunk é sincronizado (e comitado) independentemente —
// uma falha em um chunk não desfaz os chunks já sincronizados, e fica
// registrada para que a importação possa ser retomada a partir dali.
export async function runHistoricalImport(
  adAccountId: string,
  options: { months?: number } = {},
  trusted?: TrustedSyncContext,
): Promise<{ syncLog: SyncLog; chunkErrors: string[] }> {
  const context = await resolveSyncContext(trusted);
  const { organizationId, organizationTimezone } = context;
  const supabase = createAdminClient();

  const syncLog = await startSync(adAccountId, context);
  const chunkErrors: string[] = [];
  try {
    const adAccount = await assertAdAccountUsable(supabase, organizationId, adAccountId);
    const client = await getMetaMarketingClientForOrganization(organizationId);

    await syncAdAccountEntities(supabase, organizationId, adAccount, client);

    const requestedDays = Math.min((options.months ?? 12) * 31, INSIGHTS_RETENTION_DAYS);
    // "Hoje" no fuso da organização (CLAUDE.md §8) — ver runIncrementalSync.
    const today = dateInTimezone(organizationTimezone);
    let chunkEnd = today;
    let remainingDays = requestedDays;

    const chunksTotal = Math.ceil(requestedDays / HISTORICAL_CHUNK_DAYS);
    let chunksCompleted = 0;
    await updateHistoricalImportProgress(supabase, syncLog.id, { chunksTotal, chunksCompleted });

    while (remainingDays > 0) {
      const chunkDays = Math.min(HISTORICAL_CHUNK_DAYS, remainingDays);
      const chunkStart = addDays(chunkEnd, -chunkDays);
      try {
        await syncAdAccountMetrics(supabase, organizationId, adAccount, client, chunkStart, chunkEnd);
      } catch (error) {
        const appError = error instanceof AppError ? error : toAppError(error, "Falha ao importar um intervalo histórico.");
        chunkErrors.push(`${chunkStart}..${chunkEnd}: ${appError.message}`);
      }
      chunksCompleted += 1;
      await updateHistoricalImportProgress(supabase, syncLog.id, { chunksTotal, chunksCompleted });
      chunkEnd = addDays(chunkStart, -1);
      remainingDays -= chunkDays;
    }

    // `last_synced_at` só avança quando TODOS os chunks tiveram sucesso —
    // bug real encontrado nesta auditoria: a versão anterior chamava isto
    // incondicionalmente, violando a regra explícita de que a data da
    // última sincronização bem-sucedida nunca deve avançar quando a
    // operação falha (docs/specs/03-meta-marketing.md §4), mesmo numa
    // importação histórica apenas PARCIALMENTE com falha.
    if (chunkErrors.length === 0) {
      await touchLastSyncedAt(supabase, organizationId, adAccountId);
    }

    const finished = await finishSync(
      syncLog.id,
      {
        status: chunkErrors.length === 0 ? "SUCCESS" : "FAILED",
        ...(chunkErrors.length === 0 ? {} : { error: `${chunkErrors.length} intervalo(s) falharam: ${chunkErrors.join(" | ")}` }),
      } as FinishSyncInput,
      context,
    );
    return { syncLog: finished, chunkErrors };
  } catch (error) {
    const appError = error instanceof AppError ? error : toAppError(error, "Falha desconhecida na importação histórica.");
    const finished = await finishSync(syncLog.id, { status: "FAILED", error: appError.message }, context);
    return { syncLog: finished, chunkErrors };
  }
}

// Estrutura para execução programada (docs/specs/03-meta-marketing.md §4
// — "~1x/hora, configurável"). Não há cron/fila conectada a esta função
// nesta sessão (CLAUDE.md §13/§19 — sem infraestrutura de filas para ~8
// clientes); ela só define COMO a varredura decidiria o que sincronizar,
// para um futuro endpoint/rota cron chamar. `intervalMinutes` é passado
// pelo chamador (nunca lido de config persistida aqui, para a função
// permanecer pura/testável).
export async function listAdAccountsDueForSync(intervalMinutes: number): Promise<AdAccount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = createAdminClient();

  const threshold = new Date(Date.now() - intervalMinutes * 60_000).toISOString();
  const { data, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .eq("organization_id", organizationId)
    .not("client_id", "is", null)
    .eq("auto_sync_enabled", true)
    .is("removed_at", null)
    .or(`last_synced_at.is.null,last_synced_at.lt.${threshold}`);

  if (error) {
    dbFail("listAdAccountsDueForSync", "Falha ao consultar contas pendentes de sincronização.", error);
  }
  return data ?? [];
}

export interface DueSyncAccount {
  adAccount: AdAccount;
  organizationTimezone: string;
}

// Mesma varredura acima, mas entre TODAS as organizações — usada
// exclusivamente pelo endpoint de sincronização agendada
// (app/api/jobs/meta-marketing-sync), que roda sem sessão de usuário
// (nenhum organizationId de getTenantContext disponível). Sempre com
// admin client: quem decide disparar isto é o próprio endpoint, já
// autenticado pelo segredo do job, nunca um organization_id recebido na
// requisição.
export async function listAllAdAccountsDueForSync(intervalMinutes: number): Promise<DueSyncAccount[]> {
  const supabase = createAdminClient();
  const threshold = new Date(Date.now() - intervalMinutes * 60_000).toISOString();

  const { data: accounts, error } = await supabase
    .from("ad_accounts")
    .select("*")
    .not("client_id", "is", null)
    .eq("auto_sync_enabled", true)
    .is("removed_at", null)
    .or(`last_synced_at.is.null,last_synced_at.lt.${threshold},sync_requested_at.not.is.null`);
  if (error) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar contas pendentes de sincronização (todas as organizações).",
      error,
    );
  }
  if (!accounts || accounts.length === 0) return [];

  const organizationIds = Array.from(new Set(accounts.map((account) => account.organization_id)));
  const { data: organizations, error: organizationsError } = await supabase
    .from("organizations")
    .select("id, timezone")
    .in("id", organizationIds);
  if (organizationsError) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar fuso horário das organizações para sincronização agendada.",
      organizationsError,
    );
  }
  const timezoneByOrganizationId = new Map((organizations ?? []).map((org) => [org.id, org.timezone]));

  // Quem tentou há pouco (inclusive com falha, que não avança last_synced_at) espera o
  // intervalo: o job pode rodar a cada 15 min sem repetir chamadas à Meta.
  const { data: recent, error: recentError } = await supabase
    .from("sync_log")
    .select("ad_account_id")
    .in("ad_account_id", accounts.map((account) => account.id))
    .gte("started_at", threshold);
  if (recentError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar sincronizações recentes.", recentError);
  }
  const attempted = new Set((recent ?? []).map((row) => row.ad_account_id));

  // Solicitação manual (sync_requested_at) fura a espera do intervalo; o índice único de RUNNING evita duplicidade.
  const requested = (account: { sync_requested_at?: string | null }) => !!account.sync_requested_at;
  return accounts.filter((account) => requested(account as { sync_requested_at?: string | null }) || !attempted.has(account.id)).map((account) => ({
    adAccount: account,
    organizationTimezone: timezoneByOrganizationId.get(account.organization_id) ?? "America/Sao_Paulo",
  }));
}

/** Solicitação durável de atualização manual (não bloqueia a interface). Atendida logo após a resposta e, se o processo cair, pelo job. */
export async function requestManualSync(adAccountId: string, trusted?: TrustedSyncContext): Promise<TrustedSyncContext> {
  const context = await resolveSyncContext(trusted);
  const supabase = createAdminClient();
  await assertAdAccountUsable(supabase, context.organizationId, adAccountId);
  const { error } = await supabase.from("ad_accounts").update({ sync_requested_at: new Date().toISOString() }).eq("id", adAccountId).eq("organization_id", context.organizationId);
  if (error) dbFail("requestManualSync", "Falha ao registrar a solicitação de atualização.", error);
  return context;
}
