"use client";

import { useState } from "react";
import { CalendarSkeleton, SlotCalendar, type PublicSlot } from "@/app/agendar/slot-calendar";
import { fullLabel } from "@/app/agendar/date-labels";
import { MeetingInfo } from "@/app/agendar/meeting-info";
import { bookingCard, primaryButton, secondaryButton } from "@/app/agendar/booking-shell";

interface Initial { status: "CONFIRMED" | "CANCELLED"; startsAt: string; typeName: string; ownerName: string; durationMinutes: number; meetLink: string | null; timezone: string; modality: string; location: string | null }

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/booking/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

export function ManageBooking({ token, initial }: { token: string; initial: Initial }) {
  const tz = initial.timezone;
  const [state, setState] = useState(initial);
  const [mode, setMode] = useState<"view" | "reschedule">("view");
  const [available, setAvailable] = useState<{ slots: PublicSlot[]; serverNow: string } | null>(null);
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function openReschedule() {
    setMode("reschedule"); setMsg(null); setAvailable(null); setSlot(null);
    const r = await call({ action: "slots", token });
    if (r.ok) setAvailable({ slots: (r.data?.slots as PublicSlot[]) ?? [], serverNow: (r.data?.serverNow as string) ?? new Date().toISOString() });
    else { setAvailable({ slots: [], serverNow: new Date().toISOString() }); setMsg(r.status === 503 ? "Os horários estão temporariamente indisponíveis. Tente novamente em alguns minutos." : "Não foi possível carregar os horários."); }
  }
  async function reschedule() {
    if (!slot || busy) return;
    setBusy(true); setMsg(null);
    const r = await call({ action: "reschedule", token, startsAt: slot.startsAt });
    setBusy(false);
    if (r.ok) { setState({ ...state, startsAt: slot.startsAt }); setMode("view"); setSlot(null); setMsg(r.data?.sync === "SYNCED" ? "Reunião reagendada. O Google Calendar enviou a atualização ao seu e-mail." : "Reunião reagendada. A atualização do convite por e-mail ainda não foi enviada."); }
    else { const text = (r.data?.message as string) ?? "Não foi possível reagendar."; if (r.status === 409) await openReschedule(); setMsg(text); }
  }
  async function cancel() {
    if (busy || !window.confirm("Cancelar esta reunião?")) return;
    setBusy(true); setMsg(null);
    const r = await call({ action: "cancel", token });
    setBusy(false);
    if (r.ok) { setState({ ...state, status: "CANCELLED" }); setMsg("Reunião cancelada."); } else setMsg("Não foi possível cancelar agora. Tente novamente.");
  }

  const cancelled = state.status === "CANCELLED";
  return (
    <div className={`${bookingCard} md:grid md:grid-cols-[260px_minmax(0,1fr)]`}>
      <aside className="border-b border-border p-5 sm:p-6 md:border-b-0 md:border-r">
        <MeetingInfo name={state.typeName} hostName={state.ownerName} durationMinutes={state.durationMinutes} modality={state.modality} location={state.location} timeZone={tz} />
      </aside>
      <section className="min-w-0 p-4 sm:p-6">
        <p className="text-sm text-foreground-muted">{cancelled ? "Reunião cancelada" : "Sua reunião está marcada para"}</p>
        <p className={`mt-1 text-lg font-semibold ${cancelled ? "text-foreground-muted line-through" : "text-foreground"}`}>{fullLabel(state.startsAt, tz)}</p>
        {cancelled && <p className="mt-2 text-sm text-foreground-secondary">Esta reunião foi cancelada.</p>}
        {msg && <p role="status" className="mt-3 rounded-md bg-accent-subtle px-3 py-2 text-sm text-foreground">{msg}</p>}
        {!cancelled && mode === "view" && (
          <div className="mt-5 flex flex-wrap gap-3">
            {state.meetLink && <a href={state.meetLink} className={primaryButton}>Entrar na reunião</a>}
            <button type="button" onClick={() => void openReschedule()} className={secondaryButton}>Reagendar</button>
            <button type="button" onClick={() => void cancel()} disabled={busy} className="min-h-11 px-3 text-sm font-medium text-danger underline">Cancelar reunião</button>
          </div>
        )}
        {!cancelled && mode === "reschedule" && (
          <div className="mt-5 border-t border-border pt-5">
            {available === null ? <CalendarSkeleton /> : <SlotCalendar slots={available.slots} serverNow={available.serverNow} timeZone={tz} selected={slot?.startsAt ?? null} onSelect={setSlot} />}
            {slot && <p className="mt-5 text-sm text-foreground">Novo horário: <strong className="font-semibold">{fullLabel(slot.startsAt, tz)}</strong></p>}
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void reschedule()} disabled={!slot || busy} className={primaryButton}>{busy ? "Reagendando…" : "Confirmar novo horário"}</button>
              <button type="button" onClick={() => { setMode("view"); setSlot(null); setMsg(null); }} className={secondaryButton}>Voltar</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
