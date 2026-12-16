import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { correlationIdFrom, runJob } from "@/lib/jobs/run";
import { evaluateAlertsForAllOrganizations } from "@/lib/meta-marketing/alert-evaluation";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { runPerformanceForAllOrganizations } from "@/lib/performance/job";
import { runNotificationsForAllOrganizations } from "@/lib/notifications/job";
import { runBudgetForAllOrganizations } from "@/lib/ad-budget/job";
import { listAllAdAccountsDueForSync, runIncrementalSync } from "@/lib/meta-marketing/sync";
import { mapWithConcurrency } from "@/lib/concurrency";

// Agendamento periódico da sincronização Meta Marketing
// (docs/specs/03-meta-marketing.md §4 — "~1x/hora, configurável"). Este
// endpoint NÃO é um agendador: é o que um agendador EXTERNO chama
// periodicamente (CLAUDE.md — "não implemente infraestrutura externa sem
// autorização"). Compatível com qualquer um que consiga fazer uma
// requisição HTTP POST com um header Authorization — ex.: o recurso
// "Cron Jobs" do EasyPanel apontando para esta URL, ou um `curl` disparado
// por cron dentro do próprio container Docker. Configuração necessária e
// exemplos em docs/DEPLOY_CHECKLIST.md.
//
// Autenticado por segredo estático (META_MARKETING_SYNC_SECRET), nunca por
// sessão — não existe usuário logado neste contexto. Por isso varre contas
// de TODAS as organizações (listAllAdAccountsDueForSync, admin client):
// quem conseguiu chamar este endpoint já é confiável por definição (só
// quem tem o segredo o invoca), nunca um organization_id vindo da
// requisição.
const DEFAULT_INTERVAL_MINUTES = 60;

// Auditoria de performance (fase 4, frente F): antes, Promise.all
// processava TODAS as contas pendentes em paralelo, sem limite — na VPS
// real (2 vCPUs, compartilhada com dezenas de outros containers), várias
// contas pendentes na mesma janela disparavam N sincronizações
// simultâneas (cada uma chamando a Marketing API e fazendo upserts em
// lote). Limite padrão de 2 (um por vCPU), configurável sem rebuild via
// variável de ambiente — nunca infraestrutura nova (Redis/filas/workers).
const DEFAULT_SYNC_CONCURRENCY = 2;

function resolveSyncConcurrency(): number {
  const raw = process.env.META_MARKETING_SYNC_CONCURRENCY;
  if (!raw) return DEFAULT_SYNC_CONCURRENCY;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SYNC_CONCURRENCY;
}

function isValidSecret(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  // Comprimentos diferentes: nunca passa para timingSafeEqual (lançaria).
  // Não é uma fuga de timing relevante aqui (comprimento de um segredo
  // fixo de ambiente não é informação sensível por si só).
  if (receivedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

function resolveIntervalMinutes(): number {
  const raw = process.env.META_MARKETING_SYNC_INTERVAL_MINUTES;
  if (!raw) return DEFAULT_INTERVAL_MINUTES;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_INTERVAL_MINUTES;
}

export async function POST(request: Request) {
  const secret = process.env.META_MARKETING_SYNC_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/meta-marketing-sync: META_MARKETING_SYNC_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const intervalMinutes = resolveIntervalMinutes();

  let run;
  try {
    run = await runJob("meta-marketing-sync", correlationIdFrom(request), () => syncAndEvaluate(intervalMinutes));
  } catch (error) {
    console.error("POST /api/jobs/meta-marketing-sync: falha na execução", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  if (run.alreadyRunning) {
    return NextResponse.json({ success: false, error: "ALREADY_RUNNING" }, { status: 409 });
  }

  const { results, alertsEvaluated } = run.value!;
  return NextResponse.json({
    success: true,
    correlationId: run.correlationId,
    intervalMinutes,
    checked: results.length,
    results,
    alertsEvaluated,
  });
}

async function syncAndEvaluate(intervalMinutes: number) {
  const due = await listAllAdAccountsDueForSync(intervalMinutes);

  // Concorrência (revisão de segurança — duas invocações deste endpoint
  // sobrepostas, ex.: o agendador externo disparou de novo antes da
  // anterior terminar porque uma sincronização demorou mais que o
  // intervalo configurado): a proteção real NÃO é aqui, é o índice único
  // parcial `sync_log_one_running_per_ad_account` (migration
  // 20261204101000) mais a recuperação de lock travado
  // (STALE_SYNC_LOCK_TIMEOUT_MINUTES, lib/meta-marketing/sync.ts). As duas
  // invocações podem listar a MESMA conta como pendente (last_synced_at só
  // é atualizado ao final de startSync), mas só uma consegue inserir a
  // linha RUNNING — a outra recebe SYNC_ALREADY_RUNNING imediatamente,
  // ANTES de qualquer chamada à Marketing API (startSync é a primeira
  // operação de runIncrementalSync), nunca duplicando trabalho real nem
  // corrompendo sync_log. Por isso cada conta é isolada em seu próprio
  // try/catch: essa falha (e qualquer outra) nunca pode interromper a
  // varredura das demais contas de outras organizações.
  const results = await mapWithConcurrency(due, resolveSyncConcurrency(), async ({ adAccount, organizationTimezone }) => {
      try {
        const syncLog = await runIncrementalSync(adAccount.id, {
          organizationId: adAccount.organization_id,
          organizationTimezone,
        });
        return {
          adAccountId: adAccount.id,
          organizationId: adAccount.organization_id,
          status: syncLog.status,
          error: syncLog.error,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha desconhecida.";
        return {
          adAccountId: adAccount.id,
          organizationId: adAccount.organization_id,
          status: "FAILED" as const,
          error: message,
        };
      }
    },
  );

  // B12: depois da coleta, para todas as contas vinculadas (não só as
  // pendentes). Falha aqui não desfaz a sincronização.
  let alerts: Awaited<ReturnType<typeof evaluateAlertsForAllOrganizations>> = [];
  let alertsEvaluated = true;
  try {
    alerts = await evaluateAlertsForAllOrganizations();
  } catch (error) {
    console.error("meta-marketing-sync: falha ao avaliar alertas", error);
    alertsEvaluated = false;
  }

  // Verba e autonomia: não depende do relatório diário; falha isolada.
  let budget: Awaited<ReturnType<typeof runBudgetForAllOrganizations>> = [];
  let budgetEvaluated = true;
  try {
    budget = await runBudgetForAllOrganizations();
  } catch (error) {
    console.error("meta-marketing-sync: falha ao avaliar verba", error);
    budgetEvaluated = false;
  }

  // Performance Monitor: depois dos alertas de verba; falha isolada.
  let performance: Awaited<ReturnType<typeof runPerformanceForAllOrganizations>> = [];
  let performanceEvaluated = true;
  try {
    performance = await runPerformanceForAllOrganizations();
  } catch (error) {
    console.error("meta-marketing-sync: falha ao avaliar performance", error);
    performanceEvaluated = false;
  }

  // Por último: avisa as pessoas sobre o que as etapas acima registraram; falha isolada.
  let notifications: Awaited<ReturnType<typeof runNotificationsForAllOrganizations>> = [];
  let notified = true;
  try {
    notifications = await runNotificationsForAllOrganizations();
  } catch (error) {
    console.error("meta-marketing-sync: falha nas notificações", error);
    notified = false;
  }

  const organizationIds = [...new Set([...results.map((r) => r.organizationId), ...alerts.map((a) => a.organizationId)])];
  const outcomes = organizationIds.map((organizationId) => {
    const own = results.filter((r) => r.organizationId === organizationId);
    const alertFailed = !alertsEvaluated || alerts.some((a) => a.organizationId === organizationId && a.errorCode);
    return {
      organizationId,
      processed: own.filter((r) => r.status === "SUCCESS").length,
      errorCode: own.some((r) => r.status === "FAILED") ? "SYNC_FAILED" : alertFailed ? "ALERT_EVALUATION_FAILED"
        : !budgetEvaluated || budget.some((b) => b.organizationId === organizationId && b.errorCode) ? "BUDGET_FAILED"
        : !performanceEvaluated || performance.some((p) => p.organizationId === organizationId && p.errorCode) ? "PERFORMANCE_FAILED"
        : !notified || notifications.some((n) => n.organizationId === organizationId && n.errorCode) ? "NOTIFICATION_FAILED" : null,
    };
  });

  return { value: { results, alertsEvaluated }, outcomes };
}
