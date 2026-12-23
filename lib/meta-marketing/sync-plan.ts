// Plano da sincronização: fila de lotes pequenos, persistida em sync_log.state. Puro (sem I/O).
import { addDaysIso, daysBetween, halveDateRange, INSIGHTS_CHUNK_DAYS, splitDateRange, type EntityKind, type InsightLevel } from "@/lib/meta-marketing/client";
import { isTooMuchDataError, MetaApiError, isAuthError, isRateLimitError } from "@/lib/meta-marketing/errors";
import { AppError } from "@/lib/errors";

/** Janela em que os quatro níveis são concluídos juntos; ao fim dela o período conta como sincronizado. */
export const BLOCK_DAYS = 14;
const LEVELS: InsightLevel[] = ["account", "campaign", "adset", "ad"];
const SMALL_PAGE = 25;

export type SyncKind = "INCREMENTAL" | "HISTORICAL";
export interface Period { since: string; until: string }
export type Unit =
  | { t: "entities"; e: EntityKind; after: string | null; limit?: number }
  | { t: "metrics"; level: InsightLevel; since: string; until: string; limit?: number; mark?: Period }
  | { t: "funding" };
export interface SyncState { queue: Unit[]; done: number; failed: Array<{ label: string; error: string }> }

export function buildPlan(kind: SyncKind, since: string, until: string): SyncState {
  const blocks = splitDateRange(since, until, BLOCK_DAYS);
  // histórico: do mais recente para o mais antigo (o que mais importa chega primeiro, sem abrir lacuna)
  if (kind === "HISTORICAL") blocks.reverse();
  const queue: Unit[] = (["campaigns", "adsets", "ads"] as const).map((e) => ({ t: "entities", e, after: null }));
  for (const block of blocks) {
    for (const level of LEVELS) {
      for (const w of splitDateRange(block.since, block.until, INSIGHTS_CHUNK_DAYS[level])) queue.push({ t: "metrics", level, since: w.since, until: w.until });
    }
    (queue[queue.length - 1] as Extract<Unit, { t: "metrics" }>).mark = block;
  }
  queue.push({ t: "funding" });
  return { queue, done: 0, failed: [] };
}

export const progressOf = (s: SyncState) => ({ completed: s.done, total: s.done + s.queue.length });

const ENTITY_LABEL: Record<EntityKind, string> = { campaigns: "campanhas", adsets: "conjuntos", ads: "anúncios" };
export const unitLabel = (u: Unit): string =>
  u.t === "entities" ? ENTITY_LABEL[u.e] : u.t === "funding" ? "verba da conta" : `métricas (${u.level}) ${u.since}..${u.until}`;

/**
 * A consulta é grande demais (ou não respondeu a tempo): troca o lote por pedaços menores, na própria fila
 * persistida. null = já é o menor possível.
 */
export function shrink(unit: Unit, error: unknown): Unit[] | null {
  if (unit.t === "funding" || !isTooMuchDataError(error)) return null;
  if (unit.t === "metrics" && daysBetween(unit.since, unit.until) > 0) {
    const [a, b] = halveDateRange(unit.since, unit.until);
    const { mark, ...base } = unit;
    return [{ ...base, ...a }, { ...base, ...b, ...(mark ? { mark } : {}) }];
  }
  return unit.limit ? null : [{ ...unit, limit: SMALL_PAGE }];
}

const RETRY_SECONDS = [60, 300, 900, 1800, 3600];
const RATE_LIMIT_SECONDS = [900, 1800, 3600];
export const MAX_ATTEMPTS = 5;
const MAX_RATE_LIMIT_ATTEMPTS = 12;

export function classify(error: unknown): "fatal" | "rate_limit" | "transient" {
  if (error instanceof MetaApiError) {
    if (isRateLimitError(error)) return "rate_limit";
    if (isAuthError(error) || /permission/i.test(error.graphError?.message ?? "")) return "fatal";
    return "transient";
  }
  if (error instanceof AppError && (error.code === "META_NOT_CONFIGURED" || error.code === "CONFIGURATION_ERROR" || error.code === "NOT_FOUND")) return "fatal";
  return "transient";
}
export const maxAttempts = (kind: "rate_limit" | "transient") => (kind === "rate_limit" ? MAX_RATE_LIMIT_ATTEMPTS : MAX_ATTEMPTS);
export function retryDelaySeconds(kind: "rate_limit" | "transient", attempts: number): number {
  const list = kind === "rate_limit" ? RATE_LIMIT_SECONDS : RETRY_SECONDS;
  return list[Math.min(attempts, list.length - 1)];
}

/** Período incremental: tudo desde o que já está completo, revendo a janela de atribuição. */
export function incrementalSince(syncedUntil: string | null, lastSyncedDate: string | null, today: string, lookbackDays: number): string {
  const base = syncedUntil ?? lastSyncedDate ?? today;
  return addDaysIso(base < today ? base : today, -lookbackDays);
}
