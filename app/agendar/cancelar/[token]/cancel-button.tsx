"use client";

import { useState, useTransition } from "react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { cancelPublicAppointmentAction } from "@/lib/scheduling/public-actions";

export function CancelAppointmentButton({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (state === "done") {
    return <p className="text-sm font-medium text-green-700">Reunião cancelada com sucesso.</p>;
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
        className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Cancelando..." : "Confirmar cancelamento"}
      </button>
      {state === "error" && <p className="mt-3 text-sm text-red-600">{message}</p>}
    </div>
  );
}
