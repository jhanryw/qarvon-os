"use client";

import { useState, useTransition } from "react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { bookPublicAppointmentAction } from "@/lib/scheduling/public-actions";

interface Slot {
  startsAt: string;
  endsAt: string;
}

interface BookingSlotPickerProps {
  token: string;
  leadName: string;
  slots: Slot[];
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

export function BookingSlotPicker({ token, leadName, slots }: BookingSlotPickerProps) {
  const [selected, setSelected] = useState<Slot | null>(null);
  const [confirmed, setConfirmed] = useState<{ startsAt: string; meetLink: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (confirmed) {
    return (
      <div className="w-full rounded-lg border border-green-200 bg-green-50 p-6 text-center">
        <p className="text-sm font-medium text-green-800">Reunião confirmada!</p>
        <p className="mt-1 text-sm text-green-700">
          {new Date(confirmed.startsAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full", timeStyle: "short" })}
        </p>
        {confirmed.meetLink && (
          <a href={confirmed.meetLink} className="mt-3 inline-block text-sm font-medium text-green-800 underline">
            Entrar no Google Meet
          </a>
        )}
        <p className="mt-4 text-xs text-green-700">Você também receberá um e-mail de confirmação com os links de cancelamento/reagendamento.</p>
      </div>
    );
  }

  if (slots.length === 0) {
    return (
      <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600">
        Não há horários disponíveis no momento. Entre em contato com nosso time.
      </div>
    );
  }

  const grouped = groupByDay(slots);

  function confirm() {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof bookPublicAppointmentAction>>;
      try {
        result = await bookPublicAppointmentAction(token, selected.startsAt, selected.endsAt);
      } catch (e) {
        setError(communicationFailureMessage(e, "Não foi possível concluir agora (falha de comunicação). Tente novamente."));
        return;
      }
      if (result.status === "error") {
        setError(result.message ?? "Erro ao confirmar.");
        return;
      }
      setConfirmed({ startsAt: result.appointment!.starts_at, meetLink: result.appointment!.meet_link });
    });
  }

  return (
    <div className="w-full rounded-lg border border-neutral-200 bg-white p-6">
      <p className="mb-4 text-sm text-neutral-600">
        Olá, <strong>{leadName}</strong>. Escolha um horário disponível:
      </p>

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
        onClick={confirm}
        className="mt-4 w-full rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Confirmando..." : "Confirmar horário"}
      </button>
    </div>
  );
}
