// Converte um instante para a data (YYYY-MM-DD) no fuso horário informado
// — nunca o fuso do processo Node, que em produção (Docker/EasyPanel) não
// é garantidamente UTC nem o fuso da organização (CLAUDE.md §8:
// "respeitando timezone da organização"; "evitar cálculo temporal no
// frontend" continua valendo — esta função só é chamada no servidor).
// Usada para decidir o "hoje" de qualquer janela de sincronização,
// dashboard ou período de verba: calcular isso em UTC do servidor pode
// adiantar ou atrasar a virada do dia em até algumas horas em relação ao
// dia local da organização, incluindo/excluindo um dia inteiro de dados
// perto da meia-noite local.
export function dateInTimezone(timezone: string, instant: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const year = parts.find((part) => part.type === "year")!.value;
  const month = parts.find((part) => part.type === "month")!.value;
  const day = parts.find((part) => part.type === "day")!.value;
  return `${year}-${month}-${day}`;
}

// Soma/subtrai dias a uma data YYYY-MM-DD, sempre em UTC (evita o
// problema de horário de verão de usar Date local) — compartilhada entre
// o dashboard consolidado e o dashboard por cliente para não duplicar a
// mesma janela padrão de período (CLAUDE.md §9).
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Presets de período do construtor de relatórios (ETAPA 4,
// docs/specs/03-meta-marketing.md §7) — calculados a partir do "hoje" da
// organização (nunca do fuso do servidor, mesma regra de dateInTimezone
// acima), para que "semana anterior"/"mês atual"/"mês anterior" nunca
// dependam do fuso do processo Node.
export type PeriodPreset = "CUSTOM" | "PREVIOUS_WEEK" | "CURRENT_MONTH" | "PREVIOUS_MONTH";

export function resolvePeriodPreset(
  preset: PeriodPreset,
  today: string,
  custom?: { since: string; until: string },
): { since: string; until: string } {
  if (preset === "CUSTOM") {
    return custom ?? { since: addDays(today, -6), until: today };
  }

  const todayDate = new Date(`${today}T00:00:00Z`);

  if (preset === "PREVIOUS_WEEK") {
    // Segunda a domingo da semana anterior. getUTCDay(): 0=domingo..6=sábado.
    const weekday = todayDate.getUTCDay();
    const daysSinceMonday = weekday === 0 ? 6 : weekday - 1;
    const thisMonday = addDays(today, -daysSinceMonday);
    const previousMonday = addDays(thisMonday, -7);
    const previousSunday = addDays(previousMonday, 6);
    return { since: previousMonday, until: previousSunday };
  }

  if (preset === "CURRENT_MONTH") {
    const year = todayDate.getUTCFullYear();
    const month = todayDate.getUTCMonth();
    const firstDay = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    return { since: firstDay, until: today };
  }

  // PREVIOUS_MONTH
  const year = todayDate.getUTCFullYear();
  const month = todayDate.getUTCMonth();
  const firstDayPrevMonth = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const lastDayPrevMonth = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { since: firstDayPrevMonth, until: lastDayPrevMonth };
}
