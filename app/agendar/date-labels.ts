// Datas e fuso das páginas públicas: sempre pt-BR, relógio de 24 h, no fuso configurado no tipo de agendamento.
export const dateKey = (iso: string | number | Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
export const timeLabel = (iso: string, tz: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const utc = (options: Intl.DateTimeFormatOptions, date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(date);
/** "Terça-feira, 22 de dezembro" a partir de YYYY-MM-DD */
export const dayLabel = (key: string) => capitalize(utc({ weekday: "long", day: "numeric", month: "long" }, new Date(`${key}T12:00:00Z`)));
export const monthLabel = (y: number, m: number) => capitalize(utc({ month: "long", year: "numeric" }, new Date(Date.UTC(y, m, 1))));
export const fullLabel = (iso: string, tz: string) => `${dayLabel(dateKey(iso, tz))}, às ${timeLabel(iso, tz)}`;

export function timeZoneLabel(tz: string, at: Date = new Date()): string {
  const part = (name: "shortOffset" | "longGeneric") => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, timeZoneName: name }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? tz;
  const offset = part("shortOffset").replace("UTC", "GMT");
  return `${tz === "America/Sao_Paulo" ? "Horário de Brasília" : part("longGeneric")} (${offset})`;
}
