import { MetaApiError, isRetryableMetaError, type GraphApiErrorBody } from "@/lib/meta-marketing/errors";
import type { RawAccountFunding } from "@/lib/ad-budget/meta";
import type { RawAdAccount, RawInsightRow } from "@/lib/meta-marketing/normalize";

// Versão da Marketing API configurável (docs/META_SETUP.md) — nunca fixa
// no meio do código em mais de um lugar. v24.0 é a versão estável usada
// como referência nesta sessão (mesma versão citada no README do SDK
// oficial e no connector Airbyte auditados em docs/REFERENCES.md);
// confirmar/atualizar quando o app Meta for Developers existir.
export const DEFAULT_META_API_VERSION = "v24.0";
// Só os testes de navegador apontam a Graph API para um servidor local simulado (META_GRAPH_API_BASE); qualquer
// valor que não seja http(s) em localhost/127.0.0.1 é ignorado, então um valor errado nunca desvia o token.
const LOCAL_GRAPH = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const GRAPH_API_BASE = LOCAL_GRAPH.test(process.env.META_GRAPH_API_BASE ?? "") ? process.env.META_GRAPH_API_BASE! : "https://graph.facebook.com";

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_BASE_DELAY_MS = 1_000;
const DEFAULT_MAX_DELAY_MS = 30_000;
// Nenhuma resposta paginada real deveria chegar aqui — é só um limite de
// segurança contra loop infinito caso a API devolva um `paging.next`
// inconsistente (nunca confiar em dado externo sem limite, CLAUDE.md §5).
const MAX_PAGES = 500;
const INSIGHTS_PAGE_LIMIT = 100;
export type InsightLevel = "account" | "campaign" | "adset" | "ad";
export const INSIGHTS_CHUNK_DAYS: Record<InsightLevel, number> = { account: 31, campaign: 14, adset: 7, ad: 3 };

export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Divide [since, until] (inclusive) em janelas de no máximo `days` dias. */
export function splitDateRange(since: string, until: string, days: number): Array<{ since: string; until: string }> {
  const out: Array<{ since: string; until: string }> = [];
  let start = since;
  while (start <= until) {
    const end = addDaysIso(start, days - 1);
    out.push({ since: start, until: end < until ? end : until });
    start = addDaysIso(start, days);
  }
  return out;
}
export function halveDateRange(since: string, until: string): [{ since: string; until: string }, { since: string; until: string }] {
  const mid = addDaysIso(since, Math.floor(daysBetween(since, until) / 2));
  return [{ since, until: mid }, { since: addDaysIso(mid, 1), until }];
}

export interface MetaMarketingClientConfig {
  accessToken: string;
  apiVersion?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Só para teste — nunca usado em produção (default: fetch global). */
  fetchImpl?: typeof fetch;
  /** Só para teste — evita esperas reais do backoff (default: setTimeout real). */
  sleepImpl?: (ms: number) => Promise<void>;
}

export interface RequestScope {
  /** Aborta a chamada e qualquer nova tentativa (prazo do lote ou perda da reserva). */
  signal?: AbortSignal;
  maxRetries?: number;
}

export type EntityKind = "campaigns" | "adsets" | "ads";
const ENTITY_FIELDS: Record<EntityKind, string> = {
  campaigns: "id,name,effective_status,objective,created_time,updated_time",
  adsets: "id,name,campaign_id,effective_status,optimization_goal,destination_type,promoted_object,created_time,updated_time",
  ads: "id,name,adset_id,effective_status,created_time,updated_time",
};

interface GraphPaging {
  cursors?: { before?: string; after?: string };
  next?: string;
  previous?: string;
}

interface GraphListResponse<T> {
  data: T[];
  paging?: GraphPaging;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Cliente HTTP próprio (fetch nativo) para a Meta Marketing API — decisão
// de não usar a SDK oficial registrada em docs/DECISIONS.md (Etapa D
// continuação, item 1) e fundamentada em docs/REFERENCES.md. Somente
// leitura: nenhum método de escrita (criar/editar/pausar campanha) existe
// aqui de propósito (docs/specs/03-meta-marketing.md §1).
export class MetaMarketingClient {
  private readonly accessToken: string;
  private readonly apiVersion: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(config: MetaMarketingClientConfig) {
    this.accessToken = config.accessToken;
    this.apiVersion = config.apiVersion ?? DEFAULT_META_API_VERSION;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseDelayMs = config.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.maxDelayMs = config.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.sleepImpl = config.sleepImpl ?? defaultSleep;
  }

  private buildUrl(path: string, params: Record<string, string | number | undefined>): string {
    const url = new URL(`${GRAPH_API_BASE}/${this.apiVersion}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    url.searchParams.set("access_token", this.accessToken);
    return url.toString();
  }

  // Uma tentativa de requisição — sem retry (quem chama decide retentar). O prazo cobre também a leitura do
  // corpo: resposta que começa e não termina não pode prender a sincronização.
  private async requestOnce<T>(url: string, scope?: RequestScope): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const signal = scope?.signal ? AbortSignal.any([controller.signal, scope.signal]) : controller.signal;
    const startedAt = Date.now();
    try {
      let response: Response;
      let payload: unknown;
      try {
        response = await this.fetchImpl(url, { signal });
        payload = await response.json().catch((error: unknown) => {
          if (signal.aborted) throw error;
          return null;
        });
      } catch (error) {
        // Diagnóstico sem segredo: só caminho (sem query/token), duração e código do
        // erro de rede (ENOTFOUND = DNS, ETIMEDOUT/UND_ERR_CONNECT_TIMEOUT = conexão de saída).
        const aborted = signal.aborted || (error instanceof Error && error.name === "AbortError");
        const cause = (error as { cause?: { code?: string } } | null)?.cause?.code ?? "n/a";
        let path = "?";
        try { path = new URL(url).pathname; } catch { /* url inválida: mantém "?" */ }
        console.warn(`[meta-marketing] ${aborted ? "timeout" : "network"} após ${Date.now() - startedAt}ms path=${path} cause=${cause}`);
        if (aborted) throw Object.assign(new Error("Tempo limite excedido."), { name: "AbortError" });
        throw new MetaApiError(0, null, "Falha de rede ao chamar a Meta Marketing API.");
      }

      if (!response.ok) {
        const graphError = extractGraphError(payload);
        throw new MetaApiError(response.status, graphError, `Meta Marketing API respondeu HTTP ${response.status}`);
      }
      return payload as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  // Retry com backoff exponencial + jitter, só para erros classificados
  // como retentáveis (lib/meta-marketing/errors.ts — rate limit, OAuth
  // transitório, connection reset, 5xx). Erro não-retentável (token
  // inválido, permissão, 4xx de validação) propaga na primeira tentativa.
  private async requestWithRetry<T>(url: string, scope?: RequestScope): Promise<T> {
    const maxRetries = scope?.maxRetries ?? this.maxRetries;
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.requestOnce<T>(url, scope);
      } catch (error) {
        lastError = error;
        if (scope?.signal?.aborted) throw error;
        // Timeout (AbortError) tem no máximo 1 nova tentativa: repetir 5x uma
        // consulta que estourou 30s só multiplica a espera sem resolver.
        const timedOut = error instanceof Error && error.name === "AbortError";
        if (timedOut && attempt >= 1) throw error;
        const retryable = timedOut || (error instanceof MetaApiError && isRetryableMetaError(error));
        if (!retryable || attempt === maxRetries) throw error;
        const exponential = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** attempt);
        const jittered = exponential * (0.5 + Math.random() * 0.5);
        await this.sleepImpl(jittered);
      }
    }
    throw lastError;
  }

  // Segue `paging.next` (URL completa, já com todos os parâmetros — Graph
  // API cursor pagination, docs/REFERENCES.md item 1) até esgotar as
  // páginas ou atingir MAX_PAGES.
  private async getAllPages<T>(initialUrl: string, scope?: RequestScope): Promise<T[]> {
    const results: T[] = [];
    let nextUrl: string | undefined = initialUrl;
    let pages = 0;
    while (nextUrl && pages < MAX_PAGES) {
      const page: GraphListResponse<T> = await this.requestWithRetry<GraphListResponse<T>>(nextUrl, scope);
      results.push(...(page.data ?? []));
      nextUrl = page.paging?.next;
      pages += 1;
    }
    return results;
  }

  async listAdAccounts(): Promise<RawAdAccount[]> {
    const url = this.buildUrl("/me/adaccounts", {
      fields: "id,account_id,name,currency,timezone_name,account_status",
      limit: 100,
    });
    return this.getAllPages<RawAdAccount>(url);
  }

  // Dados financeiros da conta. `is_prepay_account` exige permissão de anunciante/gestor:
  // se a Meta recusar, busca o restante.
  async getAccountFunding(adAccountMetaId: string, scope?: RequestScope): Promise<RawAccountFunding> {
    const fields = "amount_spent,spend_cap,balance,currency,account_status";
    const url = (f: string) => this.buildUrl(`/${withAccountPrefixLocal(adAccountMetaId)}`, { fields: f });
    try {
      return await this.requestWithRetry<RawAccountFunding>(url(`${fields},is_prepay_account`), scope);
    } catch (error) {
      if (!(error instanceof MetaApiError)) throw error;
      return this.requestWithRetry<RawAccountFunding>(url(fields), scope);
    }
  }

  /** Uma página de campanhas/conjuntos/anúncios. Devolve só o cursor (nunca a URL, que leva o token). */
  async getEntityPage<T>(adAccountMetaId: string, kind: EntityKind, after: string | null, limit: number, scope?: RequestScope): Promise<{ data: T[]; after: string | null }> {
    const url = this.buildUrl(`/${withAccountPrefixLocal(adAccountMetaId)}/${kind}`, { fields: ENTITY_FIELDS[kind], limit, after: after ?? undefined });
    const page = await this.requestWithRetry<GraphListResponse<T>>(url, scope);
    return { data: page.data ?? [], after: page.paging?.next ? (page.paging.cursors?.after ?? null) : null };
  }

  // `level` segue o parâmetro `level` do endpoint insights (account |
  // campaign | adset | ad) — uma linha por entidade daquele nível por
  // dia (time_increment=1, docs/DECISIONS.md "tabela de métricas
  // diárias, não métricas atuais"). GET síncrono, não o modo assíncrono
  // de report run (docs/DECISIONS.md Etapa D continuação, item 2).
  // Uma janela curta por chamada: quem divide o período (e subdivide quando a Meta recusa pelo volume) é o plano
  // persistido da sincronização (lib/meta-marketing/sync.ts), para uma divisão nunca ser refeita.
  async getInsightsWindow(input: {
    adAccountMetaId: string;
    level: InsightLevel;
    since: string;
    until: string;
    limit?: number;
  }, scope?: RequestScope): Promise<RawInsightRow[]> {
    // Dimensões de ID (campaign_id/adset_id/ad_id) só existem como coluna
    // da resposta a partir do nível correspondente — pedir "ad_id" com
    // level=campaign não faz sentido (um nível acima do que a linha
    // representa) e a API rejeita campo de nível abaixo do solicitado.
    const idFields: Record<InsightLevel, string> = {
      account: "",
      campaign: "campaign_id",
      adset: "campaign_id,adset_id",
      ad: "campaign_id,adset_id,ad_id",
    };
    const fields = [
      "date_start,date_stop,account_currency",
      idFields[input.level],
      "spend,impressions,clicks,inline_link_clicks,reach,frequency,actions,action_values",
    ]
      .filter(Boolean)
      .join(",");
    const url = this.buildUrl(`/${withAccountPrefixLocal(input.adAccountMetaId)}/insights`, {
      level: input.level, fields, time_increment: 1, time_range: JSON.stringify({ since: input.since, until: input.until }),
      limit: input.limit ?? INSIGHTS_PAGE_LIMIT,
    });
    return this.getAllPages<RawInsightRow>(url, scope);
  }
}

function withAccountPrefixLocal(id: string): string {
  return id.startsWith("act_") ? id : `act_${id}`;
}

function extractGraphError(payload: unknown): GraphApiErrorBody | null {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object"
  ) {
    const error = payload.error as Record<string, unknown>;
    if (typeof error.message === "string") {
      return {
        message: error.message,
        type: typeof error.type === "string" ? error.type : undefined,
        code: typeof error.code === "number" ? error.code : undefined,
        error_subcode: typeof error.error_subcode === "number" ? error.error_subcode : undefined,
        fbtrace_id: typeof error.fbtrace_id === "string" ? error.fbtrace_id : undefined,
      };
    }
  }
  return null;
}
