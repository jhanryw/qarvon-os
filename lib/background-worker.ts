// Worker interno do processo do app (EasyPanel): retoma sincronizações da Meta pendentes ou interrompidas sem
// depender de ninguém com o OS aberto nem do intervalo do cron. Todo o estado está no banco (reserva + checkpoint),
// então várias instâncias ou um reinício no meio de um ciclo são seguros. O cron continua agendando as periódicas.
import { connectEnv } from "@/lib/connect/env";
import { connectTick } from "@/lib/connect/worker";
import { runPushQueue } from "@/lib/notifications/outbox";
import { enqueueRequestedSyncs, processOpenSyncRuns, runBudgetSeconds } from "@/lib/meta-marketing/sync";

let running = false;

export async function backgroundTick(): Promise<void> {
  if (running) return; // um ciclo por vez neste processo
  running = true;
  try {
    await runPushQueue().catch((e) => console.error("[worker] avisos:", e instanceof Error ? e.message : "erro"));
    // Sem await: o Connect tem trava própria e não pode atrasar a sincronização da Meta. Sem configuração, não roda.
    if (connectEnv().encryptionKey) void connectTick().catch((e) => console.error("[worker] connect:", e instanceof Error ? e.message : "erro"));
    await enqueueRequestedSyncs();
    await processOpenSyncRuns({ deadline: Date.now() + runBudgetSeconds() * 1000 });
  } catch (error) {
    console.error("[worker] ciclo falhou:", error instanceof Error ? error.message : "erro desconhecido");
  } finally {
    running = false;
  }
}

export function startBackgroundWorker(): void {
  const seconds = Math.max(1, Number(process.env.BACKGROUND_WORKER_INTERVAL_SECONDS) || 60);
  setInterval(() => void backgroundTick(), seconds * 1000).unref();
}
