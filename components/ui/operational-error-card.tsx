"use client";

import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";

// Hotfix P0: antes, uma falha ao carregar uma seção (ex.: métricas de
// tráfego de uma conta com muitas entidades) derrubava a página inteira
// com a tela de erro genérica do Next.js — em inglês, sem sidebar, sem
// identificador de diagnóstico. Este componente é o padrão para toda
// seção que pode falhar isoladamente: mensagem em português, o que está
// indisponível (nunca confundido com "sem dados"), identificador de
// diagnóstico (correlationId) para o proprietário reportar, e uma ação
// de tentar novamente. Usado dentro da árvore normal da página (nunca
// via error.tsx para isto) — preserva sidebar, navegação e as demais
// seções que carregaram com sucesso.
export function OperationalErrorCard({
  title = "Não foi possível carregar esta seção agora",
  description,
  correlationId,
}: {
  title?: string;
  description: string;
  correlationId?: string;
}) {
  const router = useRouter();
  return (
    <Card className="border-danger/30 bg-danger/5">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-foreground-secondary">{description}</p>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => router.refresh()}
          className="text-sm font-medium text-accent-strong hover:underline"
        >
          Tentar novamente
        </button>
        {correlationId && (
          <span className="text-xs text-foreground-secondary">
            Identificador para suporte: <code className="font-mono">{correlationId}</code>
          </span>
        )}
      </div>
    </Card>
  );
}
