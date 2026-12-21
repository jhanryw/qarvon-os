import { randomBytes } from "node:crypto";

// Rede de segurança das Server Actions: uma exceção inesperada NUNCA vira a tela genérica de erro do OS.
// Registra o detalhe técnico no servidor (sem dados pessoais/segredos), gera um código de diagnóstico curto e devolve
// um resultado de erro que a interface mostra mantendo o que o usuário preencheu.
export interface GuardedFailure { status: "error"; message: string; diagnosticId: string }

export const newDiagnosticId = () => randomBytes(3).toString("hex").toUpperCase();

function describe(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return `${error.name}${code ? `(${String(code)})` : ""}: ${error.message.slice(0, 300)} @ ${(error.stack ?? "").split("\n")[1]?.trim().slice(0, 160) ?? "?"}`;
  }
  return String(error).slice(0, 300);
}

export async function guardAction<T extends { status: string }>(action: string, task: () => Promise<T>): Promise<T | GuardedFailure> {
  try {
    return await task();
  } catch (error) {
    // redirect()/notFound() do Next lançam por design: devolve intacto
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest === "string" && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(digest)) throw error;
    const diagnosticId = newDiagnosticId();
    console.error(`[action:${action}] falha inesperada diag=${diagnosticId} ${describe(error)}`);
    return { status: "error", diagnosticId, message: `Não foi possível concluir (${action}). Seus dados foram mantidos — tente novamente. Código de diagnóstico: ${diagnosticId}.` };
  }
}
