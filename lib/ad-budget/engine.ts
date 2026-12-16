// Verba e autonomia por conta de anúncios. Puro: não lê banco.
// Regra: estimativa nunca é apresentada como saldo real; sem base confiável, "indisponível".
import { addDays } from "@/lib/meta-marketing/dates";

export type PaymentMode = "PREPAID" | "POSTPAID" | "UNKNOWN";
export type Band = "LOW_3D" | "LOW_2D" | "LOW_1D" | "DEPLETED";
export type Source = "VERIFIED" | "MANUAL" | "ESTIMATED" | "UNAVAILABLE";
export const BAND_RANK: Record<Band, number> = { LOW_3D: 1, LOW_2D: 2, LOW_1D: 3, DEPLETED: 4 };
export const BAND_LABEL: Record<Band, string> = { LOW_3D: "Menos de 3 dias", LOW_2D: "Menos de 2 dias", LOW_1D: "Menos de 1 dia", DEPLETED: "Esgotada" };
export const SOURCE_LABEL: Record<Source, string> = { VERIFIED: "Verificado pela Meta", MANUAL: "Informado manualmente", ESTIMATED: "Estimado", UNAVAILABLE: "Indisponível" };
export const MODE_LABEL: Record<PaymentMode, string> = { PREPAID: "Pré-pago", POSTPAID: "Pós-pago", UNKNOWN: "Não informado" };

export interface Settings { paymentMode: "PREPAID" | "POSTPAID" | null; controlEnabled: boolean; windowDays: number; offWeekdays: number[]; surchargePct: number; reminderHours: number | null }
export const DEFAULT_SETTINGS: Settings = { paymentMode: null, controlEnabled: true, windowDays: 7, offWeekdays: [], surchargePct: 0, reminderHours: null };
export interface Snapshot { isPrepay: boolean | null; spendCap: number | null; amountSpent: number | null; amountDue: number | null; accountStatus: number | null; syncedAt: string }
export interface Entry { id: string; kind: "BALANCE" | "RECHARGE" | "ADJUSTMENT"; amount: number; occurredAt: string; createdAt: string; daySpendAtEntry: number; note: string | null }

export interface AccountInput {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  currency: string;
  platformId: string;
  today: string; // fuso da conta
  fresh: boolean; // sincronização recente e bem-sucedida
  lastSyncedAt: string | null;
  spendByDate: Record<string, number>;
  settings: Settings;
  snapshot: Snapshot | null;
  entries: Entry[];
  localDate: (iso: string) => string;
}

export interface Position {
  accountId: string;
  accountName: string;
  clientId: string;
  clientName: string;
  currency: string;
  platformId: string;
  mode: PaymentMode;
  controlEnabled: boolean;
  reminderHours: number | null;
  /** quanto ainda pode ser gasto, pela regra mais restritiva conhecida */
  available: number | null;
  source: Source;
  basis: "SALDO" | "LIMITE" | null;
  prepaidBalance: number | null;
  spendCap: number | null;
  amountSpent: number | null;
  capRemaining: number | null;
  amountDue: number | null;
  consumedSinceReading: number | null;
  yesterdaySpend: number;
  dailyAverage: number;
  autonomyDays: number | null;
  depletionDate: string | null;
  band: Band | null;
  stale: boolean;
  note: string | null;
  lastSyncedAt: string | null;
  lastReadingAt: string | null;
  lastRecharge: { amount: number; occurredAt: string } | null;
  /** muda quando há nova leitura ou recarga: rearma os eventos */
  armKey: string;
}

const round = (n: number) => Math.round(n * 100) / 100;
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** média dos últimos N dias completos, considerando só dias com veiculação programada */
export function dailyAverage(spendByDate: Record<string, number>, today: string, windowDays: number, offWeekdays: number[]): number {
  let total = 0, days = 0;
  for (let i = 1; i <= windowDays; i++) {
    const date = addDays(today, -i);
    if (offWeekdays.includes(weekday(date))) continue;
    total += spendByDate[date] ?? 0;
    days++;
  }
  return days ? total / days : 0;
}

/** dias corridos até esgotar, a partir de hoje, pulando dias sem veiculação */
export function autonomy(available: number, average: number, today: string, offWeekdays: number[]): { days: number; date: string } | null {
  if (average <= 0) return null;
  let left = available, days = 0, date = today;
  for (let i = 0; i < 3660; i++) {
    date = addDays(today, i);
    if (offWeekdays.includes(weekday(date))) { days++; continue; }
    if (left <= average) return { days: round(days + Math.max(left, 0) / average), date };
    left -= average;
    days++;
  }
  return null;
}

export function bandFor(available: number | null, days: number | null): Band | null {
  if (available === null) return null;
  if (available <= 0) return "DEPLETED";
  if (days === null) return null;
  return days < 1 ? "LOW_1D" : days < 2 ? "LOW_2D" : days < 3 ? "LOW_3D" : null;
}

export function position(a: AccountInput): Position {
  const s = a.settings;
  const snap = a.snapshot;
  const mode: PaymentMode = s.paymentMode ?? (snap?.isPrepay === true ? "PREPAID" : snap?.isPrepay === false ? "POSTPAID" : "UNKNOWN");
  const factor = 1 + s.surchargePct / 100;
  const sorted = [...a.entries].sort((x, y) => x.occurredAt.localeCompare(y.occurredAt) || x.createdAt.localeCompare(y.createdAt));
  const reading = [...sorted].reverse().find((e) => e.kind === "BALANCE") ?? null;
  const recharge = [...sorted].reverse().find((e) => e.kind === "RECHARGE") ?? null;

  let prepaidBalance: number | null = null, consumed: number | null = null, source: Source = "UNAVAILABLE";
  if (reading && mode !== "POSTPAID") {
    const day = a.localDate(reading.occurredAt);
    const spent = Object.entries(a.spendByDate).reduce((total, [date, v]) => total + (date > day ? v : date === day ? Math.max(v - reading.daySpendAtEntry, 0) : 0), 0);
    consumed = round(spent * factor);
    const later = sorted.filter((e) => e.kind !== "BALANCE" && (e.occurredAt > reading.occurredAt || (e.occurredAt === reading.occurredAt && e.createdAt > reading.createdAt)));
    prepaidBalance = round(reading.amount + later.reduce((t, e) => t + e.amount, 0) - consumed);
    source = consumed === 0 && later.length === 0 ? "MANUAL" : "ESTIMATED";
  }

  const spendCap = snap?.spendCap && snap.spendCap > 0 ? snap.spendCap : null;
  const capRemaining = spendCap !== null && snap?.amountSpent != null ? round(spendCap - snap.amountSpent) : null;

  let available = prepaidBalance, basis: Position["basis"] = prepaidBalance === null ? null : "SALDO";
  // limite de gastos da conta é outra trava: vale a menor. Sozinho só responde pela autonomia no pós-pago.
  if (capRemaining !== null && (mode === "POSTPAID" || (prepaidBalance !== null && capRemaining < prepaidBalance))) {
    available = capRemaining;
    basis = "LIMITE";
    source = "VERIFIED";
  }

  const average = round(dailyAverage(a.spendByDate, a.today, s.windowDays, s.offWeekdays));
  // no saldo pré-pago o consumo inclui o acréscimo de impostos informado; o limite de gastos não
  const burn = basis === "SALDO" ? average * factor : average;
  const run = available !== null && available > 0 ? autonomy(available, burn, a.today, s.offWeekdays) : null;
  const autonomyDays = available !== null && available <= 0 ? 0 : run?.days ?? null;

  const note = !s.controlEnabled ? "Controle desativado para esta conta."
    : available === null
      ? mode === "POSTPAID" ? "Pós-pago sem limite de gastos informado pela Meta: não há saldo a esgotar."
        : "A Meta não informa o saldo pré-pago pela API. Registre o saldo atual para começar o controle."
      : available > 0 && average <= 0 ? "Sem consumo recente: autonomia não calculada." : null;

  return {
    accountId: a.id, accountName: a.name, clientId: a.clientId, clientName: a.clientName, currency: a.currency, platformId: a.platformId,
    mode, controlEnabled: s.controlEnabled, reminderHours: s.reminderHours, available, source, basis, prepaidBalance, spendCap, amountSpent: snap?.amountSpent ?? null, capRemaining,
    amountDue: snap?.amountDue ?? null, consumedSinceReading: consumed,
    yesterdaySpend: a.spendByDate[addDays(a.today, -1)] ?? 0, dailyAverage: average,
    autonomyDays, depletionDate: available !== null && available <= 0 ? a.today : run?.date ?? null,
    band: s.controlEnabled ? bandFor(available, autonomyDays) : null,
    stale: !a.fresh, note, lastSyncedAt: a.lastSyncedAt, lastReadingAt: reading?.occurredAt ?? null,
    lastRecharge: recharge && { amount: recharge.amount, occurredAt: recharge.occurredAt },
    armKey: [reading?.id, recharge?.id].filter(Boolean).join("+") || "api",
  };
}

export const money = (n: number | null, currency: string) => (n === null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency }));

export function message(p: Position): string {
  const head = `${p.clientName} · ${p.accountName}`;
  const what = p.basis === "LIMITE" ? "limite de gastos da conta" : "verba";
  const value = `${p.source === "VERIFIED" ? "restante" : "saldo estimado"}: ${money(p.available, p.currency)}; média: ${money(p.dailyAverage, p.currency)}/dia`;
  if (p.band === "DEPLETED") return `${head}: ${what} esgotada (${value}). Confira no Gerenciador se as campanhas pararam.`;
  return `${head}: ${what} acaba em ${BAND_LABEL[p.band!].toLowerCase()} (${value}).`;
}

export function alertFor(p: Position) {
  if (!p.band) return null;
  return { type: "LOW_BALANCE", context_key: `${p.accountId}:${p.band}`, severity: p.band === "LOW_3D" ? "WARNING" : "CRITICAL", message: message(p) };
}

export interface PastEvent { kind: Band | "REMINDER" | "RESOLVED"; dedupeKey: string; occurredAt: string }
export interface NewEvent { kind: Band | "REMINDER" | "RESOLVED"; dedupeKey: string; message: string }

/**
 * Um evento por faixa a cada ciclo. O ciclo recomeça quando a conta sai do risco (RESOLVED) ou há nova
 * leitura/recarga. Só piora gera evento; salto de >3 para <1 dia gera apenas o mais grave.
 */
export function eventsFor(p: Position, past: PastEvent[], now: Date): NewEvent[] {
  if (p.stale || !p.controlEnabled) return [];
  const history = [...past].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const resolvedAt = history.map((e) => e.kind).lastIndexOf("RESOLVED");
  const open = history.slice(resolvedAt + 1);
  if (!p.band) {
    // indisponível não é "resolvido"
    if (p.available === null || !open.length) return [];
    return [{ kind: "RESOLVED", dedupeKey: `${p.accountId}:ok:${open[open.length - 1].dedupeKey}`, message: `${p.clientName} · ${p.accountName}: verba fora da faixa de risco.` }];
  }
  const cycle = `${p.accountId}:${resolvedAt < 0 ? "0" : history[resolvedAt].occurredAt}:${p.armKey}`;
  const emitted = open.filter((e) => e.dedupeKey.startsWith(`${cycle}:`));
  const worst = Math.max(0, ...emitted.map((e) => BAND_RANK[e.kind as Band] ?? 0));
  if (BAND_RANK[p.band] > worst) return [{ kind: p.band, dedupeKey: `${cycle}:${p.band}`, message: message(p) }];
  const last = emitted[emitted.length - 1];
  const every = p.reminderHours;
  if (every && BAND_RANK[p.band] >= BAND_RANK.LOW_1D && last && now.getTime() - new Date(last.occurredAt).getTime() >= every * 3_600_000) {
    return [{ kind: "REMINDER", dedupeKey: `${cycle}:R:${last.occurredAt}`, message: message(p) }];
  }
  return [];
}

/** resumo para Cockpit e relatório */
export function portfolio(positions: Position[]) {
  const on = positions.filter((p) => p.controlEnabled);
  return {
    under3: on.filter((p) => !p.stale && p.band !== null),
    under1: on.filter((p) => !p.stale && (p.band === "LOW_1D" || p.band === "DEPLETED")),
    depleted: on.filter((p) => !p.stale && p.band === "DEPLETED"),
    unreliable: on.filter((p) => p.stale || (p.available === null && p.mode !== "POSTPAID")),
  };
}
