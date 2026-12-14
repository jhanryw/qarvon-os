import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { zonedTimeToUtc } from "@/lib/scheduling/timezone";

// B08: "hoje", períodos e limites de dia sempre no timezone da organização.
// Datas (vencimento, competência) são strings YYYY-MM-DD; só timestamptz
// precisa ser convertido para instante UTC.
export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

export type DashboardPreset = "today" | "7" | "30" | "60" | "90" | "custom";

export function periodFromPreset(
  preset: DashboardPreset,
  today: string,
  customFrom = "",
  customTo = "",
): { from: string; to: string } {
  if (preset === "custom") return { from: customFrom || today, to: customTo || today };
  if (preset === "today") return { from: today, to: today };
  return { from: addDays(today, -Number(preset)), to: today };
}

export function firstDayOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function startOfDayUtc(date: string, timezone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return zonedTimeToUtc(year, month, day, 0, 0, timezone);
}

// Intervalo inclusivo de instantes que cobre os dias locais from..to.
export function utcBounds(from: string, to: string, timezone: string): { fromIso: string; toIso: string } {
  return {
    fromIso: startOfDayUtc(from, timezone).toISOString(),
    toIso: new Date(startOfDayUtc(addDays(to, 1), timezone).getTime() - 1).toISOString(),
  };
}

export function localDateOf(instant: string, timezone: string): string {
  return dateInTimezone(timezone, new Date(instant));
}
