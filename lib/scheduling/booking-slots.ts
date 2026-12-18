// Cálculo puro (sem I/O) dos horários oferecidos por um tipo de agendamento.
// Entradas já reunidas por quem chama: ocupação do OS + Google (só intervalos).
import { utcToZonedParts, zonedTimeToUtc } from "@/lib/scheduling/timezone";

export interface BookingException {
  kind: "BLOCK" | "OVERRIDE";
  on_date: string; // YYYY-MM-DD no fuso do tipo
  start_time: string | null; // HH:MM[:SS]
  end_time: string | null;
}

export interface BookingRules {
  timezone: string;
  weeklyHours: Record<string, [string, string][]>;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  slotIntervalMinutes: number;
  dailyLimit: number | null;
  exceptions: BookingException[];
}

export interface Busy { start: Date; end: Date }
export interface Slot { startsAt: Date; endsAt: Date }

const hm = (v: string) => { const [h, m] = v.split(":").map(Number); return { h, m }; };
const pad = (n: number) => String(n).padStart(2, "0");
export const localDateKey = (d: Date, tz: string) => { const p = utcToZonedParts(d, tz); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };

/** Mesma regra do banco (_booking_slot_ok): o intervalo de segurança vale dos dois lados. */
export function conflictsWithBusy(start: Date, end: Date, busy: Busy[], before: number, after: number): boolean {
  return busy.some((b) => b.start.getTime() - before * 60_000 < end.getTime() + after * 60_000 && b.end.getTime() + after * 60_000 > start.getTime() - before * 60_000);
}

export function computeBookingSlots(rules: BookingRules, busy: Busy[], typeBookingStarts: Date[], now: Date = new Date()): Slot[] {
  const slots: Slot[] = [];
  const earliest = now.getTime() + rules.minNoticeHours * 3_600_000;
  const horizon = now.getTime() + rules.maxDaysAhead * 86_400_000;
  const today = utcToZonedParts(now, rules.timezone);
  const perDay = new Map<string, number>();
  for (const s of typeBookingStarts) { const k = localDateKey(s, rules.timezone); perDay.set(k, (perDay.get(k) ?? 0) + 1); }

  for (let offset = 0; offset <= rules.maxDaysAhead; offset += 1) {
    const anchor = new Date(Date.UTC(today.year, today.month - 1, today.day + offset, 12, 0, 0));
    const day = utcToZonedParts(anchor, rules.timezone);
    const key = `${day.year}-${pad(day.month)}-${pad(day.day)}`;
    const dayEx = rules.exceptions.filter((e) => e.on_date.slice(0, 10) === key);
    if (dayEx.some((e) => e.kind === "BLOCK" && !e.start_time)) continue; // dia inteiro bloqueado
    if (rules.dailyLimit != null && (perDay.get(key) ?? 0) >= rules.dailyLimit) continue;

    const overrides = dayEx.filter((e) => e.kind === "OVERRIDE" && e.start_time && e.end_time);
    const ranges: [string, string][] = overrides.length ? overrides.map((e) => [e.start_time!.slice(0, 5), e.end_time!.slice(0, 5)]) : rules.weeklyHours[String(day.weekday)] ?? [];
    const dayBusy: Busy[] = [...busy];
    for (const e of dayEx) {
      if (e.kind === "BLOCK" && e.start_time && e.end_time) {
        dayBusy.push({ start: zonedTimeToUtc(day.year, day.month, day.day, hm(e.start_time).h, hm(e.start_time).m, rules.timezone), end: zonedTimeToUtc(day.year, day.month, day.day, hm(e.end_time).h, hm(e.end_time).m, rules.timezone) });
      }
    }

    for (const [rs, re] of ranges) {
      const endUtc = zonedTimeToUtc(day.year, day.month, day.day, hm(re).h, hm(re).m, rules.timezone).getTime();
      let cursor = zonedTimeToUtc(day.year, day.month, day.day, hm(rs).h, hm(rs).m, rules.timezone).getTime();
      while (cursor + rules.durationMinutes * 60_000 <= endUtc) {
        const start = new Date(cursor);
        const end = new Date(cursor + rules.durationMinutes * 60_000);
        // blocos manuais valem pelo intervalo exato; ocupação real respeita o intervalo de segurança
        const manual = dayBusy.slice(busy.length);
        const blocked = manual.some((b) => b.start < end && b.end > start);
        if (cursor >= earliest && end.getTime() <= horizon && !blocked && !conflictsWithBusy(start, end, busy, rules.bufferBeforeMinutes, rules.bufferAfterMinutes)) {
          slots.push({ startsAt: start, endsAt: end });
        }
        cursor += rules.slotIntervalMinutes * 60_000;
      }
    }
  }
  return slots;
}
