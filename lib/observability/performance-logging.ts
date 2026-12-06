import { randomUUID } from "node:crypto";

// Auditoria de performance (fase 4, frente C): instrumentação leve,
// opcional e desativada por padrão. Segue o mesmo padrão já usado em
// lib/meta-marketing/observability.ts (correlationId curto,
// sanitização, nunca segredos/dados pessoais/conteúdo financeiro em
// log) — CLAUDE.md §2/§5, AGENTS.md §2.
//
// Ativação: definir PERFORMANCE_LOGGING_ENABLED=true no ambiente
// server-side (nunca NEXT_PUBLIC_, nunca chega ao navegador). Ausente
// ou "false": nenhuma medição é feita, nenhum console.log adicional —
// custo zero quando desligado. O proprietário ativa temporariamente,
// coleta os logs (saída padrão do container, já coletada pelo
// EasyPanel) e desativa depois — não requer rebuild, só reiniciar o
// container com a variável alterada (CLAUDE.md §0: alteração de
// variável é responsabilidade do proprietário no EasyPanel).
//
// Limitação deliberada (documentada em docs/PERFORMANCE.md): este
// módulo mede CADA chamada individualmente com seu próprio
// correlationId opcional — não implementa um AsyncLocalStorage
// correlacionando automaticamente todas as medições de uma mesma
// requisição Next.js. Fazer isso corretamente exigiria instrumentar o
// roteamento do App Router de forma muito mais invasiva, sem benefício
// comprovado sobre passar explicitamente o mesmo correlationId para as
// medições relacionadas de uma função que já sabe quais chamadas
// pertencem à mesma operação (ex.: getDashboardData).
export function isPerformanceLoggingEnabled(): boolean {
  return process.env.PERFORMANCE_LOGGING_ENABLED === "true";
}

export function createPerfCorrelationId(): string {
  return randomUUID().slice(0, 8);
}

export interface PerfLogEntry {
  correlationId: string;
  label: string;
  durationMs: number;
  failed: boolean;
}

function logPerfEntry(entry: PerfLogEntry): void {
  // Nunca registrar parâmetros, resultados, tokens, cookies ou qualquer
  // valor de negócio — só label (identificador fixo definido no código,
  // nunca interpolado de input do usuário), duração e se falhou.
  console.log(
    `[perf] ${entry.correlationId} ${entry.label} ${entry.durationMs.toFixed(1)}ms${entry.failed ? " FAILED" : ""}`,
  );
}

// Mede uma operação assíncrona e registra a duração quando
// PERFORMANCE_LOGGING_ENABLED=true; caso contrário, apenas executa `fn`
// sem overhead de medição. Nunca engole o erro original — sempre
// relança, só acrescenta o log de falha antes.
export async function measurePerf<T>(
  label: string,
  fn: () => Promise<T>,
  correlationId: string = createPerfCorrelationId(),
): Promise<T> {
  if (!isPerformanceLoggingEnabled()) {
    return fn();
  }
  const startedAt = performance.now();
  try {
    const result = await fn();
    logPerfEntry({ correlationId, label, durationMs: performance.now() - startedAt, failed: false });
    return result;
  } catch (error) {
    logPerfEntry({ correlationId, label, durationMs: performance.now() - startedAt, failed: true });
    throw error;
  }
}
