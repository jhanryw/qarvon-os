"use client";

import { useState } from "react";
import { SlotCalendar, fullLabel, useVisitorTimeZone, type PublicSlot } from "@/app/agendar/slot-calendar";

interface Initial { status: "CONFIRMED" | "CANCELLED"; startsAt: string; typeName: string; ownerName: string; durationMinutes: number; meetLink: string | null }

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/booking/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

export function ManageBooking({ token, initial }: { token: string; initial: Initial }) {
  const tz = useVisitorTimeZone();
  const [state, setState] = useState(initial);
  const [mode, setMode] = useState<"view" | "reschedule">("view");
  const [slots, setSlots] = useState<PublicSlot[] | null>(null);
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function openReschedule() {
    setMode("reschedule"); setMsg(null);
    const r = await call({ action: "slots", token });
    if (r.ok) setSlots((r.data?.slots as PublicSlot[]) ?? []);
    else { setSlots([]); setMsg(r.status === 503 ? "Os horários estão temporariamente indisponíveis. Tente novamente em alguns minutos." : "Não foi possível carregar os horários."); }
  }
  async function reschedule() {
    if (!slot || busy) return;
    setBusy(true); setMsg(null);
    const r = await call({ action: "reschedule", token, startsAt: slot.startsAt });
    setBusy(false);
    if (r.ok) { setState({ ...state, startsAt: slot.startsAt }); setMode("view"); setSlot(null); setMsg(r.data?.sync === "SYNCED" ? "Reunião reagendada. O Google Calendar enviou a atualização ao seu e-mail." : "Reunião reagendada. A atualização do convite por e-mail ainda não foi enviada."); }
    else { setMsg((r.data?.message as string) ?? "Não foi possível reagendar."); if (r.status === 409) void openReschedule(); }
  }
  async function cancel() {
    if (busy || !window.confirm("Cancelar esta reunião?")) return;
    setBusy(true); setMsg(null);
    const r = await call({ action: "cancel", token });
    setBusy(false);
    if (r.ok) { setState({ ...state, status: "CANCELLED" }); setMsg("Reunião cancelada."); } else setMsg("Não foi possível cancelar agora. Tente novamente.");
  }

  return (
    <div className="w-full rounded-lg border border-neutral-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-neutral-900">{state.typeName}</h2>
      <p className="mt-1 text-xs text-neutral-500">com {state.ownerName} · {state.durationMinutes} min</p>
      <p className={`mt-3 text-sm capitalize ${state.status === "CANCELLED" ? "text-neutral-400 line-through" : "text-neutral-900"}`}>{fullLabel(state.startsAt, tz)}</p>
      {state.status === "CANCELLED" && <p className="mt-2 text-sm text-neutral-600">Esta reunião foi cancelada.</p>}
      {msg && <p role="status" className="mt-3 text-sm text-neutral-700">{msg}</p>}
      {state.status === "CONFIRMED" && mode === "view" && (
        <div className="mt-5 flex gap-3">
          <button onClick={() => void openReschedule()} className="rounded-md border border-neutral-900 px-4 py-2 text-sm text-neutral-900">Reagendar</button>
          <button onClick={() => void cancel()} disabled={busy} className="rounded-md px-4 py-2 text-sm text-red-700 underline">Cancelar reunião</button>
        </div>
      )}
      {mode === "reschedule" && (
        <div className="mt-5 border-t border-neutral-200 pt-4">
          <p className="mb-3 text-xs text-neutral-500">Fuso horário: {tz}</p>
          {slots === null ? <p className="text-sm text-neutral-500">Carregando horários…</p> : <SlotCalendar slots={slots} timeZone={tz} selected={slot?.startsAt ?? null} onSelect={setSlot} />}
          <div className="mt-4 flex gap-3">
            <button onClick={() => void reschedule()} disabled={!slot || busy} className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50">{busy ? "Reagendando…" : "Confirmar novo horário"}</button>
            <button onClick={() => { setMode("view"); setSlot(null); }} className="text-sm text-neutral-600 underline">Voltar</button>
          </div>
        </div>
      )}
    </div>
  );
}
