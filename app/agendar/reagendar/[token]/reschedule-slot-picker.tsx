"use client";

import { useState, useTransition } from "react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { reschedulePublicAppointmentAction } from "@/lib/scheduling/public-actions";
import { SlotCalendar, type PublicSlot } from "@/app/agendar/slot-calendar";
import { fullLabel } from "@/app/agendar/date-labels";
import { bookingCard, bookingNotice, primaryButton } from "@/app/agendar/booking-shell";

const TZ = "America/Sao_Paulo";

export function RescheduleSlotPicker({ token, slots, serverNow }: { token: string; slots: PublicSlot[]; serverNow: string }) {
  const [selected, setSelected] = useState<PublicSlot | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) return <p role="status" className={bookingNotice}>Reunião reagendada para <strong className="text-foreground">{fullLabel(done, TZ)}</strong>. Você receberá um novo e-mail de confirmação.</p>;

  function confirm() {
    if (!selected) return;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof reschedulePublicAppointmentAction>>;
      try {
        result = await reschedulePublicAppointmentAction(token, selected.startsAt, selected.endsAt);
      } catch (e) {
        setError(communicationFailureMessage(e, "Não foi possível concluir agora (falha de comunicação). Tente novamente."));
        return;
      }
      if (result.status === "error") { setError(result.message ?? "Erro ao reagendar."); return; }
      setDone(selected.startsAt);
    });
  }

  return (
    <div className={`${bookingCard} p-4 sm:p-6`}>
      <SlotCalendar slots={slots} serverNow={serverNow} timeZone={TZ} selected={selected?.startsAt ?? null} onSelect={setSelected} />
      {selected && <p className="mt-5 text-sm font-semibold text-foreground">{fullLabel(selected.startsAt, TZ)}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      <button type="button" disabled={!selected || pending} onClick={confirm} className={`${primaryButton} mt-4 w-full`}>{pending ? "Reagendando..." : "Confirmar novo horário"}</button>
    </div>
  );
}
