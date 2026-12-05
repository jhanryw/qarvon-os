import { zonedTimeToUtc, utcToZonedParts } from "@/lib/scheduling/timezone";

export type AgendaView = "month" | "week" | "day";

export interface AgendaRange {
  from: string; // ISO (timestamptz), início do período no timezone da org
  to: string;
  label: string;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Calcula o intervalo [from, to] (em UTC, para consultar appointments)
// correspondente à visão mensal/semanal/diária, ancorada numa data de
// referência no timezone da organização (CLAUDE.md §8 — cálculo temporal
// no servidor, nunca repetido no frontend).
export function getAgendaRange(view: AgendaView, referenceDate: Date, timezone: string): AgendaRange {
  const ref = utcToZonedParts(referenceDate, timezone);

  if (view === "day") {
    const from = zonedTimeToUtc(ref.year, ref.month, ref.day, 0, 0, timezone);
    const to = zonedTimeToUtc(ref.year, ref.month, ref.day, 23, 59, timezone);
    return { from: from.toISOString(), to: to.toISOString(), label: `${pad(ref.day)}/${pad(ref.month)}/${ref.year}` };
  }

  if (view === "week") {
    // weekday: 0=domingo..6=sábado — semana começa na segunda (1).
    const diffToMonday = ref.weekday === 0 ? -6 : 1 - ref.weekday;
    const mondayAnchor = new Date(Date.UTC(ref.year, ref.month - 1, ref.day + diffToMonday, 12, 0, 0));
    const monday = utcToZonedParts(mondayAnchor, timezone);
    const from = zonedTimeToUtc(monday.year, monday.month, monday.day, 0, 0, timezone);
    const sundayAnchor = new Date(Date.UTC(monday.year, monday.month - 1, monday.day + 6, 12, 0, 0));
    const sunday = utcToZonedParts(sundayAnchor, timezone);
    const to = zonedTimeToUtc(sunday.year, sunday.month, sunday.day, 23, 59, timezone);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      label: `${pad(monday.day)}/${pad(monday.month)} – ${pad(sunday.day)}/${pad(sunday.month)}/${sunday.year}`,
    };
  }

  const from = zonedTimeToUtc(ref.year, ref.month, 1, 0, 0, timezone);
  const lastDay = daysInMonth(ref.year, ref.month);
  const to = zonedTimeToUtc(ref.year, ref.month, lastDay, 23, 59, timezone);
  return { from: from.toISOString(), to: to.toISOString(), label: `${MONTH_NAMES[ref.month - 1]} de ${ref.year}` };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
