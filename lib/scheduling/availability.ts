// Sem "server-only": é lógica pura (sem I/O), testada diretamente em
// lib/scheduling/availability.test.ts — mesmo critério de
// lib/meta-marketing/normalize.ts (cálculo puro fica sem a diretiva;
// só módulos que tocam rede/banco a têm).
import { utcToZonedParts, zonedTimeToUtc } from "@/lib/scheduling/timezone";

export interface AvailabilitySettings {
  timezone: string;
  weeklyHours: Record<string, [string, string][]>; // "0".."6" -> [["09:00","12:00"], ...]
  meetingDurationMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
}

export interface BusyInterval {
  start: Date;
  end: Date;
}

export interface AvailableSlot {
  startsAt: Date;
  endsAt: Date;
}

function parseHourMinute(value: string): { hour: number; minute: number } {
  const [hour, minute] = value.split(":").map(Number);
  return { hour, minute };
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && aEnd > bStart;
}

// Gera os horários disponíveis dentro das regras configuradas, excluindo
// antecedência mínima, limite de dias futuros e qualquer conflito com os
// intervalos ocupados informados (appointments do Qarvon OS + freebusy do
// Google, já combinados por quem chama — lib/scheduling/queries.ts).
// "Horários de atendimento configuráveis" + "duração"/"intervalo entre
// reuniões"/"antecedência mínima"/"limite de dias futuros" — todos do
// commercial_availability_rules — docs/specs/06-scheduling.md.
export function computeAvailableSlots(
  settings: AvailabilitySettings,
  busy: BusyInterval[],
  now: Date = new Date(),
): AvailableSlot[] {
  const slots: AvailableSlot[] = [];
  const earliestStart = new Date(now.getTime() + settings.minNoticeHours * 60 * 60 * 1000);
  const horizon = new Date(now.getTime() + settings.maxDaysAhead * 24 * 60 * 60 * 1000);
  const stepMinutes = settings.meetingDurationMinutes + settings.bufferMinutes;

  const todayLocal = utcToZonedParts(now, settings.timezone);

  for (let dayOffset = 0; dayOffset <= settings.maxDaysAhead; dayOffset += 1) {
    const dayUtcAnchor = new Date(
      Date.UTC(todayLocal.year, todayLocal.month - 1, todayLocal.day + dayOffset, 12, 0, 0),
    );
    const dayLocal = utcToZonedParts(dayUtcAnchor, settings.timezone);
    const ranges = settings.weeklyHours[String(dayLocal.weekday)] ?? [];

    for (const [rangeStart, rangeEnd] of ranges) {
      const start = parseHourMinute(rangeStart);
      const end = parseHourMinute(rangeEnd);

      let cursor = zonedTimeToUtc(dayLocal.year, dayLocal.month, dayLocal.day, start.hour, start.minute, settings.timezone);
      const rangeEndUtc = zonedTimeToUtc(dayLocal.year, dayLocal.month, dayLocal.day, end.hour, end.minute, settings.timezone);

      while (cursor.getTime() + settings.meetingDurationMinutes * 60_000 <= rangeEndUtc.getTime()) {
        const slotEnd = new Date(cursor.getTime() + settings.meetingDurationMinutes * 60_000);

        const withinWindow = cursor >= earliestStart && slotEnd <= horizon;
        const conflicts = busy.some((b) => overlaps(cursor, slotEnd, b.start, b.end));

        if (withinWindow && !conflicts) {
          slots.push({ startsAt: new Date(cursor), endsAt: new Date(slotEnd) });
        }

        cursor = new Date(cursor.getTime() + stepMinutes * 60_000);
      }
    }
  }

  return slots;
}
