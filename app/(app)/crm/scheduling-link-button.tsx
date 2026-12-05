"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { issuePublicBookingLinkAction } from "@/lib/scheduling/public-actions";

// Um link já é gerado automaticamente quando o lead qualificado chega
// pelo formulário (lib/events/dispatch.ts, docs/DECISIONS.md #28). Este
// botão continua disponível como alternativa manual — útil para leads
// cadastrados diretamente no CRM, ou para gerar um novo link caso o
// automático tenha expirado/sido usado.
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
