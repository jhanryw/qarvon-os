"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { issuePublicBookingLinkAction } from "@/lib/scheduling/public-actions";

// "Acesso após a conclusão e qualificação do formulário comercial"
// (docs/specs/06-scheduling.md) — por isso este botão é uma ação manual
// de quem está vendo o lead no CRM (já qualificado por critério humano),
// não um link gerado automaticamente a cada lead criado.
export function SchedulingLinkButton({ leadId }: { leadId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await issuePublicBookingLinkAction(leadId);
            if (result.status === "error") {
              setError(result.message ?? "Erro ao gerar link.");
              return;
            }
            setUrl(result.url ?? null);
          })
        }
      >
        {pending ? "Gerando..." : "Gerar link de agendamento"}
      </Button>
      {url && (
        <p className="mt-2 break-all text-xs text-neutral-600">
          {url}
          <button
            type="button"
            className="ml-2 font-medium text-accent underline"
            onClick={() => navigator.clipboard.writeText(url)}
          >
            Copiar
          </button>
        </p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
