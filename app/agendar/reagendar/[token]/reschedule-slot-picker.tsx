"use client";

import { useState, useTransition } from "react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { reschedulePublicAppointmentAction } from "@/lib/scheduling/public-actions";

interface Slot {
  startsAt: string;
  endsAt: string;
}

function groupByDay(slots: Slot[]): Map<string, Slot[]> {
  const map = new Map<string, Slot[]>();
  for (const slot of slots) {
    const date = new Date(slot.startsAt);
    const key = date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", weekday: "short" });
    const list = map.get(key) ?? [];
    list.push(slot);
    map.set(key, list);
  }
  return map;
}

export function RescheduleSlotPicker({ token, slots }: { token: string; slots: Slot[] }) {
  const [selected, setSelected] = useState<Slot | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) {
    return <p className="text-sm font-medium text-green-700">Reunião reagendada com sucesso. Você receberá um novo e-mail de confirmação.</p>;
  }

  if (slots.length === 0) {
    return (
      <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600">
        Não há novos horários disponíveis no momento. Entre em contato com nosso time.
      </div>
    );
  }

  const grouped = groupByDay(slots);

  return (
    <div className="w-full rounded-lg border border-neutral-200 bg-white p-6">
      <div className="max-h-80 space-y-4 overflow-y-auto">
        {Array.from(grouped.entries()).map(([day, daySlots]) => (
          <div key={day}>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-400">{day}</p>
            <div className="flex flex-wrap gap-2">
              {daySlots.map((slot) => (
                <button
                  key={slot.startsAt}
                  type="button"
                  onClick={() => setSelected(slot)}
                  className={`rounded-md border px-3 py-1.5 text-sm ${
                    selected?.startsAt === slot.startsAt
                      ? "border-neutral-900 bg-neutral-900 text-white"
                      : "border-neutral-200 text-neutral-700 hover:border-neutral-400"
                  }`}
                >
                  {new Date(slot.startsAt).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <button
        type="button"
        disabled={!selected || pending}
        onClick={() =>
          startTransition(async () => {
            if (!selected) return;
            let result: Awaited<ReturnType<typeof reschedulePublicAppointmentAction>>;
            try {
              result = await reschedulePublicAppointmentAction(token, selected.startsAt, selected.endsAt);
            } catch (e) {
              setError(communicationFailureMessage(e, "Não foi possível concluir agora (falha de comunicação). Tente novamente."));
              return;
            }
            if (result.status === "error") {
              setError(result.message ?? "Erro ao reagendar.");
              return;
            }
            setDone(true);
          })
        }
        className="mt-4 w-full rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Reagendando..." : "Confirmar novo horário"}
      </button>
    </div>
  );
}
