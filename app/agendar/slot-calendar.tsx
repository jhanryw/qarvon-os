"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

export interface PublicSlot { startsAt: string; endsAt: string }

const dateKey = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const timeLabel = (iso: string, tz: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const fullLabel = (iso: string, tz: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const visitorTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
const noopSubscribe = () => () => {};
/** Fuso do visitante sem divergência de hidratação: servidor usa Brasília, o navegador assume o próprio fuso. */
export function useVisitorTimeZone(): string {
  return useSyncExternalStore(noopSubscribe, visitorTimeZone, () => "America/Sao_Paulo");
}

/** Calendário de datas com horários livres + lista de horários do dia (no fuso do visitante). */
export function SlotCalendar({ slots, timeZone, selected, onSelect }: { slots: PublicSlot[]; timeZone: string; selected: string | null; onSelect: (slot: PublicSlot) => void }) {
  const byDay = useMemo(() => {
    const map = new Map<string, PublicSlot[]>();
    for (const s of slots) { const k = dateKey(s.startsAt, timeZone); map.set(k, [...(map.get(k) ?? []), s]); }
    return map;
  }, [slots, timeZone]);
  const firstKey = [...byDay.keys()].sort()[0];
  const [cursor, setCursor] = useState<{ y: number; m: number } | null>(null);
  const [day, setDay] = useState<string | null>(null);
  if (!firstKey) return <p className="text-sm text-neutral-600">Não há horários disponíveis no momento. Volte em breve.</p>;

  const view = cursor ?? { y: Number(firstKey.slice(0, 4)), m: Number(firstKey.slice(5, 7)) - 1 };
  const first = new Date(Date.UTC(view.y, view.m, 1));
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: Array<number | null> = [...Array(first.getUTCDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const keyFor = (d: number) => `${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const monthLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(first);
  const move = (delta: number) => { const d = new Date(Date.UTC(view.y, view.m + delta, 1)); setCursor({ y: d.getUTCFullYear(), m: d.getUTCMonth() }); };
  const daySlots = day ? byDay.get(day) ?? [] : [];

  return (
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_200px]">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => move(-1)} aria-label="Mês anterior" className="rounded-md px-2 py-1 text-neutral-600 hover:bg-neutral-100">‹</button>
          <span className="text-sm font-medium capitalize text-neutral-900">{monthLabel}</span>
          <button type="button" onClick={() => move(1)} aria-label="Próximo mês" className="rounded-md px-2 py-1 text-neutral-600 hover:bg-neutral-100">›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-neutral-500">{["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => d === null ? <span key={i} /> : (
            <button key={i} type="button" disabled={!byDay.has(keyFor(d))} onClick={() => setDay(keyFor(d))} aria-pressed={day === keyFor(d)}
              className={`aspect-square rounded-full text-sm ${day === keyFor(d) ? "bg-neutral-900 text-white" : byDay.has(keyFor(d)) ? "bg-neutral-100 font-medium text-neutral-900 hover:bg-neutral-200" : "text-neutral-300"}`}>{d}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs text-neutral-500">{day ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "long" }).format(new Date(`${day}T12:00:00Z`)) : "Escolha uma data"}</p>
        <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {daySlots.map((s) => (
            <button key={s.startsAt} type="button" onClick={() => onSelect(s)} aria-pressed={selected === s.startsAt}
              className={`rounded-md border px-3 py-2 text-sm ${selected === s.startsAt ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 text-neutral-900 hover:border-neutral-900"}`}>{timeLabel(s.startsAt, timeZone)}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
