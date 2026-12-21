"use client";

import { useEffect } from "react";
import { Card } from "@/components/ui/card";
import { isStaleDeployError, STALE_DEPLOY_MESSAGE } from "@/lib/observability/stale-deploy";

// Hotfix P0 (digest "3164626847"): rede de segurança para qualquer erro não
// tratado explicitamente dentro de uma rota operacional. Renderiza dentro de
// app/(app)/layout.tsx — preserva sidebar e navegação em vez da tela de
// erro genérica do Next.js (em inglês, tela preta, sem sidebar). Páginas
// com um ponto de falha conhecido (ex.: trafego-pago/[clientId]) tratam o
// erro inline com OperationalErrorCard, isolando a seção afetada; este
// boundary cobre o que não foi tratado inline.
export default function AppSectionError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(`AppSectionError: erro não tratado (digest=${error.digest ?? "indisponível"})`, error);
  }, [error]);

  if (isStaleDeployError(error)) {
    return (
      <div className="space-y-6">
        <Card className="border-warning/30 bg-warning/5">
          <p className="text-sm font-medium text-foreground">Nova versão do sistema disponível</p>
          <p className="mt-1 text-sm text-foreground-secondary">{STALE_DEPLOY_MESSAGE}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-3 text-sm font-medium text-accent-strong hover:underline">
            Atualizar a página
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="border-danger/30 bg-danger/5">
        <p className="text-sm font-medium text-foreground">Não foi possível carregar esta página agora</p>
        <p className="mt-1 text-sm text-foreground-secondary">
          Ocorreu uma falha inesperada. Você pode tentar novamente; se o
          problema persistir, informe o identificador abaixo ao suporte.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="text-sm font-medium text-accent-strong hover:underline"
          >
            Tentar novamente
          </button>
          {error.digest && (
            <span className="text-xs text-foreground-secondary">
              Identificador para suporte: <code className="font-mono">{error.digest}</code>
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}
