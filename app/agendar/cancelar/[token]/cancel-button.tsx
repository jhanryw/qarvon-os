"use client";

import { useState, useTransition } from "react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { cancelPublicAppointmentAction } from "@/lib/scheduling/public-actions";

export function CancelAppointmentButton({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (state === "done") {
    return <p className="text-sm font-medium text-success">Reunião cancelada com sucesso.</p>;
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            let result: Awaited<ReturnType<typeof cancelPublicAppointmentAction>>;
            try {
              result = await cancelPublicAppointmentAction(token);
            } catch (e) {
              setState("error");
              setMessage(communicationFailureMessage(e, "Não foi possível concluir agora (falha de comunicação). Tente novamente."));
              return;
            }
            if (result.status === "error") {
              setState("error");
              setMessage(result.message ?? "Erro ao cancelar.");
              return;
            }
            setState("done");
          })
        }
        className="min-h-11 w-full rounded-md bg-danger px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Cancelando..." : "Confirmar cancelamento"}
      </button>
      {state === "error" && <p className="mt-3 text-sm text-danger">{message}</p>}
    </div>
  );
}
