"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { bookPublicAppointmentAction } from "@/lib/scheduling/public-actions";
import { SlotCalendar, type PublicSlot } from "@/app/agendar/slot-calendar";
import { fullLabel } from "@/app/agendar/date-labels";
import { bookingCard, primaryButton } from "@/app/agendar/booking-shell";

const TZ = "America/Sao_Paulo"; // links legados por token: fuso fixo, como antes

export function BookingSlotPicker({ token, leadName, slots, serverNow }: { token: string; leadName: string; slots: PublicSlot[]; serverNow: string }) {
  const [selected, setSelected] = useState<PublicSlot | null>(null);
  const [confirmed, setConfirmed] = useState<{ startsAt: string; meetLink: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (confirmed) {
    return (
      <div className={`${bookingCard} p-6 text-center`}>
        <CheckCircle2 className="mx-auto size-12 text-accent-strong" aria-hidden />
        <h2 className="mt-3 text-lg font-semibold text-foreground">Reunião confirmada!</h2>
        <p className="mt-2 text-base text-foreground">{fullLabel(confirmed.startsAt, TZ)}</p>
        {confirmed.meetLink && <a href={confirmed.meetLink} className={`${primaryButton} mt-4`}>Entrar no Google Meet</a>}
        <p className="mt-4 text-sm text-foreground-secondary">Você também receberá um e-mail de confirmação com os links de cancelamento/reagendamento.</p>
      </div>
    );
  }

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
      if (result.status === "error") { setError(result.message ?? "Erro ao confirmar."); return; }
      setConfirmed({ startsAt: result.appointment!.starts_at, meetLink: result.appointment!.meet_link });
    });
  }

  return (
    <div className={`${bookingCard} p-4 sm:p-6`}>
      <p className="mb-4 text-sm text-foreground-secondary">Olá, <strong className="text-foreground">{leadName}</strong>. Escolha um horário disponível (Horário de Brasília):</p>
      <SlotCalendar slots={slots} serverNow={serverNow} timeZone={TZ} selected={selected?.startsAt ?? null} onSelect={setSelected} />
      {selected && <p className="mt-5 text-sm font-semibold text-foreground">{fullLabel(selected.startsAt, TZ)}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      <button type="button" disabled={!selected || pending} onClick={confirm} className={`${primaryButton} mt-4 w-full`}>{pending ? "Confirmando..." : "Confirmar horário"}</button>
    </div>
  );
}
