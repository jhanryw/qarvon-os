/** "1.234,56", "1234.56" ou "-50"; vazio/ inválido = undefined */
export function parseAmount(v: unknown): number | undefined {
  const s = String(v ?? "").replace(/R\$|\s/g, "");
  if (!s) return undefined;
  // com vírgula, pontos são milhar; sem vírgula, "1.500" é ambíguo e vale como milhar
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined;
}

/** data e hora digitadas no fuso da conta → instante UTC */
export function zonedToUtc(local: string, timezone: string): Date {
  const guess = new Date(`${local}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(guess).map((p) => [p.type, p.value]));
  const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  return new Date(guess.getTime() - (shown - guess.getTime()));
}
