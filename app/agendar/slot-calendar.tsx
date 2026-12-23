"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dateKey, dayLabel, monthLabel, timeLabel, timeZoneLabel } from "@/app/agendar/date-labels";

export interface PublicSlot { startsAt: string; endsAt: string }

const noopSubscribe = () => () => {};
const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "";

/** Aviso só quando o aparelho está em um fuso com hora diferente da exibida. */
function OtherZoneHint({ timeZone }: { timeZone: string }) {
  const device = useSyncExternalStore(noopSubscribe, deviceTimeZone, () => "");
  if (!device || timeZoneLabel(device).split("(")[1] === timeZoneLabel(timeZone).split("(")[1]) return null;
  return <p className="text-xs text-warning">Seu aparelho está em outro fuso: os horários abaixo são do {timeZoneLabel(timeZone)}.</p>;
}

export function CalendarSkeleton() {
  return (
    <div role="status" aria-label="Carregando horários" className="grid animate-pulse gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-7 gap-1.5">{Array.from({ length: 35 }, (_, i) => <span key={i} className="aspect-square rounded-full bg-background-subtle" />)}</div>
      <div className="grid grid-cols-2 content-start gap-2">{Array.from({ length: 8 }, (_, i) => <span key={i} className="h-11 rounded-md bg-background-subtle" />)}</div>
      <span className="sr-only">Carregando horários…</span>
    </div>
  );
}

/**
 * Calendário + horários do dia, no fuso do tipo de agendamento. Abre no mês/dia de hoje (hora do servidor); sem
 * horários hoje, seleciona a próxima data disponível e avisa. Todos os horários ficam visíveis (sem rolagem interna).
 */
export function SlotCalendar({ slots, serverNow, timeZone, selected, onSelect }: {
  slots: PublicSlot[]; serverNow: string; timeZone: string; selected: string | null; onSelect: (slot: PublicSlot | null) => void;
}) {
  // relógio do servidor + tempo decorrido na página: horários que passaram somem sem depender do relógio do aparelho
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const opened = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - opened), 30_000);
    return () => clearInterval(timer);
  }, [serverNow]);
  const now = Date.parse(serverNow) + elapsed;
  const today = dateKey(now, timeZone);

  const byDay = useMemo(() => {
    const map = new Map<string, PublicSlot[]>();
    for (const s of [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      if (Date.parse(s.startsAt) <= now) continue;
      const k = dateKey(s.startsAt, timeZone);
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return map;
  }, [slots, timeZone, now]);
  const keys = [...byDay.keys()].sort();
  const auto = byDay.has(today) ? today : keys[0] ?? null;

  const [picked, setPicked] = useState<string | null>(null);
  const [cursor, setCursor] = useState<{ y: number; m: number } | null>(null);
  const day = picked && byDay.has(picked) ? picked : auto;
  const monthOf = (k: string) => ({ y: Number(k.slice(0, 4)), m: Number(k.slice(5, 7)) - 1 });
  const view = cursor ?? monthOf(day ?? today);
  const index = (v: { y: number; m: number }) => v.y * 12 + v.m;
  const canBack = index(view) > index(monthOf(today));
  const canForward = keys.length > 0 && index(view) < index(monthOf(keys[keys.length - 1]));
  const move = (delta: number) => { const d = new Date(Date.UTC(view.y, view.m + delta, 1)); setCursor({ y: d.getUTCFullYear(), m: d.getUTCMonth() }); };
  const offsetCells = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const keyFor = (d: number) => `${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const arrow = "flex size-11 items-center justify-center rounded-full text-foreground hover:bg-background-subtle disabled:opacity-25 disabled:hover:bg-transparent";

  if (!keys.length) {
    return <p role="status" className="rounded-lg bg-background-subtle px-4 py-8 text-center text-sm text-foreground-secondary">Não há horários disponíveis no momento. Tente novamente em breve.</p>;
  }
  const times = day ? byDay.get(day) ?? [] : [];

  return (
    <div className="space-y-3">
      <OtherZoneHint timeZone={timeZone} />
      {!picked && day !== today && day && (
        <p role="status" className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-foreground">Não há horários hoje. Mostrando a próxima data disponível: <strong className="font-semibold">{dayLabel(day)}</strong>.</p>
      )}
      <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => move(-1)} disabled={!canBack} aria-label="Mês anterior" className={arrow}><ChevronLeft className="size-5" aria-hidden /></button>
            <span aria-live="polite" className="text-sm font-semibold text-foreground">{monthLabel(view.y, view.m)}</span>
            <button type="button" onClick={() => move(1)} disabled={!canForward} aria-label="Próximo mês" className={arrow}><ChevronRight className="size-5" aria-hidden /></button>
          </div>
          <div aria-hidden className="grid grid-cols-7 text-center text-xs font-medium text-foreground-muted">{["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <span key={d}>{d}</span>)}</div>
          <div className="mt-1 grid grid-cols-7 justify-items-center gap-1">
            {Array.from({ length: offsetCells }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const k = keyFor(i + 1), available = byDay.has(k), chosen = day === k, past = k < today, isToday = k === today;
              return (
                <button key={k} type="button" data-date={k} disabled={!available} aria-pressed={chosen} aria-current={isToday ? "date" : undefined}
                  aria-label={`${dayLabel(k)}${isToday ? ", hoje" : ""}${available ? ", disponível" : past ? ", já passou" : ", indisponível"}`}
                  onClick={() => { setPicked(k); setCursor(null); onSelect(null); }}
                  className={`relative aspect-square w-full max-w-11 rounded-full text-sm ${chosen ? "bg-accent-strong font-semibold text-accent-strong-foreground"
                    : available ? "bg-accent-subtle font-semibold text-accent-strong hover:bg-accent/25"
                    : past ? "text-foreground-muted/40" : "text-foreground-muted/80"} ${isToday && !chosen ? "ring-1 ring-inset ring-accent-strong" : ""}`}>
                  {i + 1}
                  {isToday && <span aria-hidden className={`absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full ${chosen ? "bg-accent-strong-foreground" : "bg-accent-strong"}`} />}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-3 flex min-h-11 items-center text-sm font-semibold text-foreground">{day ? dayLabel(day) : "Escolha uma data"}</p>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-2">
            {times.map((s) => (
              <button key={s.startsAt} type="button" onClick={() => onSelect(s)} aria-pressed={selected === s.startsAt}
                className={`min-h-11 rounded-md border text-sm font-semibold tabular-nums ${selected === s.startsAt ? "border-accent-strong bg-accent-strong text-accent-strong-foreground" : "border-border bg-surface text-foreground hover:border-accent-strong"}`}>
                {timeLabel(s.startsAt, timeZone)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
