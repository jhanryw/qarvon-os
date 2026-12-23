"use client";

import { PHASE_LABEL, type AccountSyncStatus, type SyncPhase } from "@/lib/meta-marketing/sync-status";

const TONE: Record<SyncPhase, string> = {
  never: "text-foreground-muted", queued: "text-foreground-secondary", syncing: "text-accent-strong", history: "text-accent-strong",
  retry: "text-warning", partial: "text-warning", synced: "text-success", failed: "text-danger",
};

const when = (iso: string, timeZone: string) => new Date(iso).toLocaleString("pt-BR", { timeZone, dateStyle: "short", timeStyle: "short" });
const day = (date: string) => date.split("-").reverse().join("/");

export function SyncStatusView({ status, timeZone }: { status: AccountSyncStatus; timeZone: string }) {
  const lines: Array<[string, string]> = [];
  if (status.active && status.batchesTotal) lines.push(["Lotes concluídos", `${status.batchesDone ?? 0} de ${status.batchesTotal}`]);
  if (status.active && status.rangeSince && status.rangeUntil) lines.push(["Período em processamento", `${day(status.rangeSince)} a ${day(status.rangeUntil)}`]);
  if (status.syncedUntil) lines.push(["Dados completos", status.syncedSince ? `${day(status.syncedSince)} a ${day(status.syncedUntil)}` : `até ${day(status.syncedUntil)}`]);
  if (status.active && status.startedAt) lines.push(["Início", when(status.startedAt, timeZone)]);
  if (status.lastActivityAt) lines.push([status.active ? "Última atividade" : "Última tentativa", when(status.lastActivityAt, timeZone)]);
  lines.push(["Última sincronização bem-sucedida", status.lastSuccessAt ? when(status.lastSuccessAt, timeZone) : "nunca"]);
  if (status.requestedAt) lines.push(["Atualização solicitada", when(status.requestedAt, timeZone)]);
  if (status.nextAttemptAt) lines.push(["Próxima tentativa", when(status.nextAttemptAt, timeZone)]);
  return (
    <div className="space-y-0.5 text-xs">
      <p className={`font-medium ${TONE[status.phase]}`} role="status">
        {PHASE_LABEL[status.phase]}
        {status.historical && status.active && status.phase !== "history" ? " (histórico)" : ""}
      </p>
      {lines.map(([k, v]) => (
        <p key={k} className="text-foreground-muted">{k}: <span className="text-foreground-secondary">{v}</span></p>
      ))}
      {status.reason && <p className="max-w-xs break-words text-foreground-secondary">Motivo: {status.reason}</p>}
      {status.reason && status.diagnosticId && <p className="text-foreground-muted">Diagnóstico: {status.diagnosticId.slice(0, 8)}</p>}
    </div>
  );
}
