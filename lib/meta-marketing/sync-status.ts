// Estado da sincronização como a pessoa o vê. Puro: derivado só do que está gravado (nunca porcentagem estimada).
import type { AdAccount, SyncLog } from "@/lib/meta-marketing/types";

export type SyncPhase = "never" | "queued" | "syncing" | "history" | "retry" | "partial" | "synced" | "failed";

export const PHASE_LABEL: Record<SyncPhase, string> = {
  never: "Nunca sincronizada",
  queued: "Aguardando sincronização",
  syncing: "Sincronizando",
  history: "Processando dados históricos",
  retry: "Aguardando nova tentativa",
  partial: "Sincronização parcial",
  synced: "Sincronizado",
  failed: "Falha de integração",
};

export interface AccountSyncStatus {
  phase: SyncPhase;
  /** há trabalho aberto: a tela continua consultando */
  active: boolean;
  historical: boolean;
  batchesDone: number | null;
  batchesTotal: number | null;
  rangeSince: string | null;
  rangeUntil: string | null;
  syncedSince: string | null;
  syncedUntil: string | null;
  startedAt: string | null;
  lastActivityAt: string | null;
  lastSuccessAt: string | null;
  requestedAt: string | null;
  nextAttemptAt: string | null;
  reason: string | null;
  diagnosticId: string | null;
}

type Account = Pick<AdAccount, "sync_requested_at" | "last_synced_at" | "synced_since" | "synced_until">;

const openPhase = (run: SyncLog, now: number): SyncPhase => {
  if (run.lease_expires_at && Date.parse(run.lease_expires_at) > now) return run.kind === "HISTORICAL" ? "history" : "syncing";
  if (run.next_attempt_at && Date.parse(run.next_attempt_at) > now) return "retry";
  return "queued";
};
const RANK: Record<string, number> = { syncing: 0, history: 1, retry: 2, queued: 3 };

/** `runs`: trabalhos abertos da conta e o último encerrado (qualquer ordem). */
export function describeSync(account: Account, runs: SyncLog[], now: number = Date.now()): AccountSyncStatus {
  const open = runs.filter((r) => r.status === "RUNNING").sort((a, b) => RANK[openPhase(a, now)] - RANK[openPhase(b, now)]);
  const finished = runs.filter((r) => r.status !== "RUNNING").sort((a, b) => b.started_at.localeCompare(a.started_at));
  const run = open[0] ?? finished[0] ?? null;

  let phase: SyncPhase;
  if (open[0]) phase = openPhase(open[0], now);
  else if (account.sync_requested_at) phase = "queued";
  else if (!run) phase = account.last_synced_at ? "synced" : "never";
  else if (run.status === "SUCCESS") phase = "synced";
  else phase = (run.chunks_completed ?? 0) > 0 ? "partial" : "failed";

  return {
    phase,
    active: open.length > 0 || Boolean(account.sync_requested_at),
    historical: run?.kind === "HISTORICAL",
    batchesDone: run?.chunks_completed ?? null,
    batchesTotal: run?.chunks_total ?? null,
    rangeSince: run?.range_since ?? null,
    rangeUntil: run?.range_until ?? null,
    syncedSince: account.synced_since,
    syncedUntil: account.synced_until,
    startedAt: run?.started_at ?? null,
    lastActivityAt: run ? (run.heartbeat_at ?? run.finished_at ?? run.started_at) : null,
    lastSuccessAt: account.last_synced_at,
    requestedAt: account.sync_requested_at,
    nextAttemptAt: phase === "retry" ? (run?.next_attempt_at ?? null) : null,
    reason: run?.status === "RUNNING" ? run.last_error : run?.status === "FAILED" ? run.error : null,
    diagnosticId: run?.diagnostic_id ?? null,
  };
}
