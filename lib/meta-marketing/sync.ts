import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeFunding } from "@/lib/ad-budget/meta";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getMetaMarketingClientForOrganization } from "@/lib/meta-marketing/integration";
import { toAppError } from "@/lib/meta-marketing/errors";
import { mapWithConcurrency } from "@/lib/concurrency";
import { createCorrelationId, logMetaMarketingFailure } from "@/lib/meta-marketing/observability";
import { addDaysIso, MetaMarketingClient, type RequestScope } from "@/lib/meta-marketing/client";
import {
  normalizeAd,
  normalizeAdSet,
  normalizeCampaign,
  normalizeInsightRow,
  type NormalizedMetricRow,
  type RawAd,
  type RawAdSet,
  type RawCampaign,
} from "@/lib/meta-marketing/normalize";
import {
  buildPlan,
  classify,
  incrementalSince,
  maxAttempts,
  progressOf,
  retryDelaySeconds,
  shrink,
  unitLabel,
  type SyncKind,
  type SyncState,
  type Unit,
} from "@/lib/meta-marketing/sync-plan";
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

// Sincronização retomável (docs/specs/03-meta-marketing.md §4).
//
// Uma linha de sync_log é um TRABALHO que pode atravessar várias execuções e reinícios do servidor:
//  - a fila de lotes e o ponto de retomada ficam no banco (state);
//  - quem executa detém uma reserva curta, renovada por heartbeat; reserva vencida = processo morto;
//  - cada lote grava dados e ponto de retomada na mesma transação, e só se a reserva ainda for sua
//    (um processo antigo não grava nada);
//  - cada execução tem orçamento de tempo; o que faltar continua na próxima (job ou o processo interno).
const UNIQUE_VIOLATION = "23505";

const envSeconds = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
const leaseSeconds = () => envSeconds("META_SYNC_LEASE_SECONDS", 120);
const unitTimeoutSeconds = () => envSeconds("META_SYNC_UNIT_TIMEOUT_SECONDS", 240);
export const runBudgetSeconds = () => envSeconds("META_SYNC_RUN_BUDGET_SECONDS", 240);

export const ATTRIBUTION_LOOKBACK_DAYS = 28;
// Limite de retenção de insights da própria API (~37 meses) (docs/DECISIONS.md item 7).
export const INSIGHTS_RETENTION_DAYS = 1123;
const WRITE_BATCH = 500;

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

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
async function rpc<T>(supabase: SupabaseServerClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const call = (supabase as unknown as { rpc: Rpc }).rpc.bind(supabase);
  const { data, error } = await call(fn, args);
  if (error) dbFail(fn, "Falha ao registrar o andamento da sincronização.", error);
  return data as T;
}

async function getRun(supabase: SupabaseServerClient, runId: string): Promise<SyncLog | null> {
  const { data, error } = await supabase.from("sync_log").select("*").eq("id", runId).maybeSingle();
  if (error) dbFail("getRun", "Falha ao consultar a sincronização.", error);
  return data;
}

async function openRun(supabase: SupabaseServerClient, adAccountId: string, kind: SyncKind): Promise<SyncLog | null> {
  const { data, error } = await supabase.from("sync_log").select("*").eq("ad_account_id", adAccountId).eq("kind", kind).eq("status", "RUNNING").maybeSingle();
  if (error) dbFail("openRun", "Falha ao consultar a sincronização em andamento.", error);
  return data;
}

/**
 * Registra o trabalho (não executa). Já havendo um aberto do mesmo tipo, devolve-o — é isso que impede
 * duas sincronizações concorrentes da mesma conta. `retryNow` antecipa uma nova tentativa agendada.
 */
export async function enqueueSync(
  adAccountId: string,
  kind: SyncKind,
  trusted?: TrustedSyncContext,
  options: { months?: number; retryNow?: boolean } = {},
): Promise<SyncLog> {
  const { organizationId, organizationTimezone } = await resolveSyncContext(trusted);
  const supabase = createAdminClient();
  const adAccount = await assertAdAccountUsable(supabase, organizationId, adAccountId);

  const reuse = async (open: SyncLog) => {
    if (!options.retryNow || !open.next_attempt_at) return open;
    const { error } = await supabase.from("sync_log").update({ next_attempt_at: null }).eq("id", open.id).eq("organization_id", organizationId);
    if (error) dbFail("enqueueSync", "Falha ao antecipar a nova tentativa.", error);
    return { ...open, next_attempt_at: null };
  };
  const existing = await openRun(supabase, adAccountId, kind);
  if (existing) return reuse(existing);

  // "Hoje" no fuso da organização (CLAUDE.md §8), nunca no fuso do servidor.
  const today = dateInTimezone(organizationTimezone);
  const since =
    kind === "HISTORICAL"
      ? addDaysIso(today, -Math.min((options.months ?? 12) * 31, INSIGHTS_RETENTION_DAYS))
      : incrementalSince(
          adAccount.synced_until,
          adAccount.last_synced_at ? dateInTimezone(organizationTimezone, new Date(adAccount.last_synced_at)) : null,
          today,
          ATTRIBUTION_LOOKBACK_DAYS,
        );
  const oldest = addDaysIso(today, -INSIGHTS_RETENTION_DAYS);
  const { data, error } = await supabase
    .from("sync_log")
    .insert({ organization_id: organizationId, ad_account_id: adAccountId, status: "RUNNING", kind, range_since: since < oldest ? oldest : since, range_until: today })
    .select("*")
    .single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      const winner = await openRun(supabase, adAccountId, kind);
      if (winner) return reuse(winner);
    }
    dbFail("enqueueSync", "Falha ao iniciar sincronização.", error);
  }
  return data;
}

// --- Execução de um lote ----------------------------------------------

interface Write { entity: "campaigns" | "ad_sets" | "ads" | "metrics" | null; rows: unknown[]; after?: string | null }

const LEVEL_TYPE: Record<string, MetricEntityType> = { account: "AD_ACCOUNT", campaign: "CAMPAIGN", adset: "AD_SET", ad: "AD" };

function metricRow(level: string, row: NormalizedMetricRow) {
  return {
    entity_type: LEVEL_TYPE[level],
    entity_meta_id: level === "campaign" ? row.metaCampaignId : level === "adset" ? row.metaAdSetId : level === "ad" ? row.metaAdId : null,
    date: row.date,
    currency: row.currency,
    spend: row.spend,
    impressions: row.impressions,
    clicks: row.clicks,
    link_clicks: row.linkClicks,
    reach: row.reach,
    frequency: row.frequency,
    leads: row.leads,
    conversations_started: row.conversationsStarted,
    purchases: row.purchases,
    conversion_value: row.conversionValue,
    add_to_cart: row.addToCart,
  };
}

// Verba da conta (Incremento 3): limite de gastos e tipo de pagamento. Falha aqui nunca
// reprova a sincronização de métricas; o dado antigo expira pela data.
async function syncAccountFunding(supabase: SupabaseServerClient, organizationId: string, adAccount: AdAccount, client: MetaMarketingClient, scope: RequestScope) {
  try {
    const raw = await client.getAccountFunding(adAccount.meta_account_id, scope);
    const { error } = await supabase.from("ad_budget_api_snapshots").upsert(
      { ad_account_id: adAccount.id, organization_id: organizationId, ...normalizeFunding(raw, adAccount.currency), synced_at: new Date().toISOString() },
      { onConflict: "ad_account_id" },
    );
    if (error) console.error("sync: falha ao gravar verba da conta", error.code);
  } catch (error) {
    console.error("sync: falha ao consultar verba da conta", error instanceof Error ? error.message : "erro");
  }
}

async function fetchUnit(supabase: SupabaseServerClient, adAccount: AdAccount, client: MetaMarketingClient, unit: Unit, scope: RequestScope): Promise<Write> {
  if (unit.t === "funding") {
    await syncAccountFunding(supabase, adAccount.organization_id, adAccount, client, scope);
    return { entity: null, rows: [] };
  }
  if (unit.t === "metrics") {
    const raw = await client.getInsightsWindow({ adAccountMetaId: adAccount.meta_account_id, level: unit.level, since: unit.since, until: unit.until, limit: unit.limit }, scope);
    return { entity: "metrics", rows: raw.map((r) => metricRow(unit.level, normalizeInsightRow(r))) };
  }
  const page = await client.getEntityPage<RawCampaign | RawAdSet | RawAd>(adAccount.meta_account_id, unit.e, unit.after, unit.limit ?? 100, scope);
  const base = (e: { metaId: string; name: string; status: string; metaCreatedTime: string | null; metaUpdatedTime: string | null }) => ({
    meta_id: e.metaId, name: e.name, status: e.status, meta_created_time: e.metaCreatedTime, meta_updated_time: e.metaUpdatedTime,
  });
  if (unit.e === "campaigns") {
    return { entity: "campaigns", after: page.after, rows: (page.data as RawCampaign[]).map(normalizeCampaign).map((c) => ({ ...base(c), objective: c.objective })) };
  }
  if (unit.e === "adsets") {
    return {
      entity: "ad_sets", after: page.after,
      rows: (page.data as RawAdSet[]).map(normalizeAdSet).map((a) => ({
        ...base(a), campaign_meta_id: a.metaCampaignId, optimization_goal: a.optimizationGoal, destination_type: a.destinationType, promoted_custom_event_type: a.promotedCustomEvent,
      })),
    };
  }
  return { entity: "ads", after: page.after, rows: (page.data as RawAd[]).map(normalizeAd).map((a) => ({ ...base(a), ad_set_meta_id: a.metaAdSetId })) };
}

/** Quem perdeu a reserva não pode gravar nem encerrar nada. */
class LeaseLost extends Error {}

interface Lease { supabase: SupabaseServerClient; runId: string; token: string }

async function commit(lease: Lease, write: Write, state: SyncState | null, mark?: { since: string; until: string }): Promise<void> {
  const send = async (rows: unknown[], final: boolean) => {
    const ok = await rpc<boolean>(lease.supabase, "meta_sync_commit", {
      p_run: lease.runId, p_token: lease.token, p_entity: rows.length ? write.entity : null, p_rows: rows,
      p_state: final ? state : null,
      p_completed: final && state ? progressOf(state).completed : null,
      p_total: final && state ? progressOf(state).total : null,
      p_synced_since: final && mark ? mark.since : null,
      p_synced_until: final && mark ? mark.until : null,
      p_lease_seconds: leaseSeconds(),
    });
    if (!ok) throw new LeaseLost();
  };
  let i = 0;
  for (; i + WRITE_BATCH < write.rows.length; i += WRITE_BATCH) await send(write.rows.slice(i, i + WRITE_BATCH), false);
  await send(write.rows.slice(i), true);
}

async function release(lease: Lease, outcome: "YIELD" | "RETRY" | "SUCCESS" | "FAILED", error?: string, retrySeconds?: number, state?: SyncState): Promise<void> {
  await rpc<boolean>(lease.supabase, "meta_sync_release", {
    p_run: lease.runId, p_token: lease.token, p_outcome: outcome, p_error: error ?? null, p_retry_seconds: retrySeconds ?? null, p_state: state ?? null,
  });
}

/** Lote com prazo e heartbeat: trabalho que demora mas avança continua dono; travado é abortado. */
async function withHeartbeat<T>(lease: Lease, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const lost = new LeaseLost();
  const deadline = setTimeout(() => controller.abort(), unitTimeoutSeconds() * 1000);
  const beat = setInterval(() => {
    void Promise.resolve((lease.supabase as unknown as { rpc: Rpc }).rpc("meta_sync_heartbeat", { p_run: lease.runId, p_token: lease.token, p_lease_seconds: leaseSeconds() }))
      .then(({ data, error }) => { if (!error && data === false) controller.abort(lost); })
      .catch(() => undefined); // falha pontual do banco: o commit decide
  }, (leaseSeconds() * 1000) / 4);
  try {
    return await work(controller.signal);
  } catch (error) {
    throw controller.signal.reason === lost ? lost : error;
  } finally {
    clearTimeout(deadline);
    clearInterval(beat);
  }
}

const periodsText = (s: SyncState) => `${s.failed.length} intervalo(s) falharam: ${s.failed.map((f) => `${f.label}: ${f.error}`).join(" | ")}`;

/** Tira da fila o lote que esgotou as tentativas. Sem a hierarquia não há como continuar. */
function giveUp(state: SyncState, message: string): boolean {
  const [unit, ...rest] = state.queue;
  if (unit.t === "entities") return false;
  state.queue = rest;
  state.failed.push({ label: unitLabel(unit), error: message });
  return true;
}

async function execute(lease: Lease, run: SyncLog, deadline: number): Promise<void> {
  const { supabase } = lease;
  let adAccount: AdAccount;
  let client: MetaMarketingClient;
  try {
    adAccount = await assertAdAccountUsable(supabase, run.organization_id, run.ad_account_id);
    if (adAccount.removed_at) throw new AppError("NOT_FOUND", "Conta de anúncio removida do sistema.");
    client = await getMetaMarketingClientForOrganization(run.organization_id);
  } catch (error) {
    const appError = error instanceof AppError ? error : toAppError(error, "Falha desconhecida na sincronização.");
    if (classify(appError) === "fatal" || run.attempts + 1 >= maxAttempts("transient")) return release(lease, "FAILED", appError.message);
    return release(lease, "RETRY", appError.message, retryDelaySeconds("transient", run.attempts));
  }

  let state = run.state as unknown as SyncState | null;
  let attempts = run.attempts;
  if (!state) {
    const today = run.range_until ?? dateInTimezone("America/Sao_Paulo");
    state = buildPlan(run.kind as SyncKind, run.range_since ?? addDaysIso(today, -ATTRIBUTION_LOOKBACK_DAYS), today);
    await commit(lease, { entity: null, rows: [] }, state);
    attempts = 0;
  }
  // Processo morrendo sempre no mesmo lote (ex.: falta de memória): não repete para sempre.
  if (attempts >= maxAttempts("rate_limit") || (attempts >= maxAttempts("transient") && run.last_error?.includes("interrompida"))) {
    const message = "o processamento foi interrompido repetidamente neste lote.";
    if (!state.queue.length || !giveUp(state, message)) return release(lease, "FAILED", `Sincronização encerrada: ${message}`);
    await commit(lease, { entity: null, rows: [] }, state);
    attempts = 0;
  }

  while (state.queue.length) {
    if (Date.now() >= deadline) return release(lease, "YIELD");
    const [unit, ...rest]: Unit[] = state.queue;
    try {
      const write = await withHeartbeat(lease, (signal) => fetchUnit(supabase, adAccount, client, unit, { signal, maxRetries: 2 }));
      const next: SyncState = write.after && unit.t === "entities"
        ? { ...state, queue: [{ ...unit, after: write.after }, ...rest] }
        : { ...state, queue: rest, done: state.done + 1 };
      await commit(lease, write, next, unit.t === "metrics" && !next.failed.length ? unit.mark : undefined);
      state = next;
      attempts = 0;
    } catch (error) {
      if (error instanceof LeaseLost) throw error;
      const smaller: Unit[] | null = classify(error) === "fatal" ? null : shrink(unit, error);
      if (smaller) {
        console.warn(`[meta-marketing] lote ${unitLabel(unit)} dividido (diagnóstico ${run.diagnostic_id})`);
        state = { ...state, queue: [...smaller, ...rest] };
        await commit(lease, { entity: null, rows: [] }, state);
        attempts = 0;
        continue;
      }
      const appError = error instanceof AppError ? error : toAppError(error, "Falha ao consultar a Meta.", unitLabel(unit));
      const message = `${appError.message} (lote: ${unitLabel(unit)})`;
      const kind = classify(error);
      if (kind === "fatal") return release(lease, "FAILED", message, undefined, state);
      if (attempts + 1 < maxAttempts(kind)) return release(lease, "RETRY", message, retryDelaySeconds(kind, attempts), state);
      if (!giveUp(state, appError.message)) return release(lease, "FAILED", message, undefined, state);
      await commit(lease, { entity: null, rows: [] }, state);
      attempts = 0;
    }
  }
  return state.failed.length ? release(lease, "FAILED", periodsText(state), undefined, state) : release(lease, "SUCCESS", undefined, undefined, state);
}

/**
 * Executa um trabalho até concluir, até o prazo ou até precisar esperar. `claimed: false` = outro processo já
 * está nele, há outra execução da mesma conta ou a nova tentativa ainda não venceu. Falha nunca é lançada
 * para a fila: fica registrada no próprio sync_log.
 */
export async function processRun(runId: string, options: { deadline?: number } = {}): Promise<{ claimed: boolean; run: SyncLog | null }> {
  const supabase = createAdminClient();
  const claimed = await rpc<SyncLog[] | null>(supabase, "meta_sync_claim", { p_run: runId, p_lease_seconds: leaseSeconds() });
  const run = claimed?.[0];
  if (!run) return { claimed: false, run: await getRun(supabase, runId) };
  const lease: Lease = { supabase, runId, token: run.lease_token! };
  try {
    await execute(lease, run, options.deadline ?? Date.now() + runBudgetSeconds() * 1000);
  } catch (error) {
    if (!(error instanceof LeaseLost)) {
      const message = error instanceof AppError ? error.message : "Falha inesperada durante a sincronização.";
      console.error(`sync: execução interrompida (diagnóstico ${run.diagnostic_id})`, error instanceof Error ? error.message : "erro");
      // se nem isto gravar (banco fora), a reserva vence e outra execução retoma
      await release(lease, run.attempts + 1 >= maxAttempts("transient") ? "FAILED" : "RETRY", message, retryDelaySeconds("transient", run.attempts)).catch(() => undefined);
    }
  }
  return { claimed: true, run: await getRun(supabase, runId) };
}

/** Trabalhos abertos prontos para executar (todas as organizações): incremental antes de histórico. */
export async function processOpenSyncRuns(options: { deadline?: number; concurrency?: number; adAccountId?: string } = {}): Promise<SyncLog[]> {
  const supabase = createAdminClient();
  const deadline = options.deadline ?? Date.now() + runBudgetSeconds() * 1000;
  let query = supabase.from("sync_log").select("id, kind, next_attempt_at, lease_expires_at, heartbeat_at, started_at").eq("status", "RUNNING");
  if (options.adAccountId) query = query.eq("ad_account_id", options.adAccountId);
  const { data, error } = await query;
  if (error) dbFail("processOpenSyncRuns", "Falha ao consultar sincronizações em aberto.", error);
  const now = Date.now();
  const past = (iso: string | null) => !iso || Date.parse(iso) <= now;
  const ready = (data ?? [])
    .filter((r) => past(r.next_attempt_at) && past(r.lease_expires_at))
    .sort((a, b) => (a.kind === b.kind ? (a.heartbeat_at ?? a.started_at).localeCompare(b.heartbeat_at ?? b.started_at) : a.kind === "INCREMENTAL" ? -1 : 1));
  const results = await mapWithConcurrency(ready, options.concurrency ?? 1, async (r) => {
    if (Date.now() >= deadline) return null;
    try {
      const { claimed, run } = await processRun(r.id, { deadline });
      return claimed ? run : null;
    } catch (error) {
      console.error("sync: falha ao processar", error instanceof Error ? error.message : "erro");
      return null;
    }
  });
  return results.filter((r): r is SyncLog => r !== null);
}

/** Pedidos manuais que ficaram sem trabalho registrado (processo caiu logo após o clique). */
export async function enqueueRequestedSyncs(): Promise<void> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("ad_accounts").select("id, organization_id").not("sync_requested_at", "is", null).is("removed_at", null);
  if (error) dbFail("enqueueRequestedSyncs", "Falha ao consultar solicitações pendentes.", error);
  for (const account of data ?? []) {
    const { data: org } = await supabase.from("organizations").select("timezone").eq("id", account.organization_id).maybeSingle();
    await enqueueSync(account.id, "INCREMENTAL", { organizationId: account.organization_id, organizationTimezone: org?.timezone ?? "America/Sao_Paulo" });
  }
}

async function runNow(adAccountId: string, kind: SyncKind, trusted: TrustedSyncContext | undefined, options: { months?: number; deadline?: number }): Promise<SyncLog> {
  const context = await resolveSyncContext(trusted);
  const queued = await enqueueSync(adAccountId, kind, context, { months: options.months, retryNow: true });
  const { claimed, run } = await processRun(queued.id, { deadline: options.deadline });
  if (!claimed && run?.status === "RUNNING") {
    throw new AppError("SYNC_ALREADY_RUNNING", "Já existe uma sincronização em andamento para esta conta.");
  }
  return run ?? queued;
}

export const runIncrementalSync = (adAccountId: string, trusted?: TrustedSyncContext, options: { deadline?: number } = {}) =>
  runNow(adAccountId, "INCREMENTAL", trusted, options);
export const runHistoricalImport = (adAccountId: string, options: { months?: number; deadline?: number } = {}, trusted?: TrustedSyncContext) =>
  runNow(adAccountId, "HISTORICAL", trusted, options);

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
  // intervalo: o job pode rodar a cada 15 min sem repetir chamadas à Meta. Importação histórica
  // não conta como tentativa incremental.
  const { data: recent, error: recentError } = await supabase
    .from("sync_log")
    .select("ad_account_id")
    .in("ad_account_id", accounts.map((account) => account.id))
    .eq("kind", "INCREMENTAL")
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
