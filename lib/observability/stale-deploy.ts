import { unstable_isUnrecognizedActionError } from "next/navigation";

// Página aberta de um deploy anterior chamando uma Server Action que o servidor atual não conhece
// ("Failed to find Server Action"). Recarregar resolve; a operação NUNCA é repetida automaticamente.
export const STALE_DEPLOY_MESSAGE =
  "O sistema foi atualizado enquanto esta página estava aberta. Atualize a página (Ctrl+Shift+R) e repita a operação. Nada foi gravado por esta tentativa.";

export function isStaleDeployError(error: unknown): boolean {
  if (unstable_isUnrecognizedActionError(error)) return true;
  return error instanceof Error && /Failed to find Server Action|was not found on the server/i.test(error.message);
}

/** Mensagem de falha de comunicação: específica para versão desatualizada, genérica para o resto. */
export function communicationFailureMessage(error: unknown, generic: string): string {
  return isStaleDeployError(error) ? STALE_DEPLOY_MESSAGE : generic;
}
