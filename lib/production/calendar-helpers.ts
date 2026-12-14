import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
// Grade de 6 semanas (42 dias) para o calendário editorial/agenda de
// produção, começando no domingo da semana da data 1 do mês.

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  inMonth: boolean;
  isToday: boolean;
}

export function parseYearMonth(
  value: string | undefined,
  today: string = dateInTimezone(DEFAULT_TIMEZONE),
): { year: number; month: number } {
  if (value && /^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split("-").map(Number);
    if (month >= 1 && month <= 12) return { year, month };
  }
  const [year, month] = today.split("-").map(Number);
  return { year, month };
}

function toISODate(year: number, month: number, day: number): string {
  const date = new Date(year, month - 1, day);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getMonthGridDays(
  year: number,
  month: number,
  todayISO: string = dateInTimezone(DEFAULT_TIMEZONE),
): CalendarDay[] {
  const firstOfMonth = new Date(year, month - 1, 1);
  const startOffset = firstOfMonth.getDay();
  const gridStart = new Date(year, month - 1, 1 - startOffset);

  const days: CalendarDay[] = [];
  for (let i = 0; i < 42; i++) {
    const current = new Date(gridStart);
    current.setDate(gridStart.getDate() + i);
    const iso = toISODate(current.getFullYear(), current.getMonth() + 1, current.getDate());
    days.push({
      date: iso,
      inMonth: current.getMonth() === month - 1,
      isToday: iso === todayISO,
    });
  }
  return days;
}

export function shiftYearMonth(year: number, month: number, delta: number): string {
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthRangeForGrid(year: number, month: number): { from: string; to: string } {
  const days = getMonthGridDays(year, month);
  return { from: days[0].date, to: days[days.length - 1].date };
}
