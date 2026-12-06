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
