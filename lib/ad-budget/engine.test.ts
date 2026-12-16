import { describe, expect, it } from "vitest";
import { alertFor, DEFAULT_SETTINGS, eventsFor, portfolio, position, type AccountInput, type Entry, type PastEvent } from "@/lib/ad-budget/engine";
import { parseAmount, zonedToUtc } from "@/lib/ad-budget/input";
import { normalizeFunding } from "@/lib/ad-budget/meta";
import { MetaMarketingClient } from "@/lib/meta-marketing/client";
import { addDays } from "@/lib/meta-marketing/dates";

// Dados fictícios. Média fixa de R$ 100/dia nos 7 dias completos anteriores.
const today = "2026-12-16";
const spend = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays(today, -i - 1), 100]));
const reading = (amount: number, extra: Partial<Entry> = {}): Entry => ({ id: "r1", kind: "BALANCE", amount, occurredAt: `${today}T12:00:00.000Z`, createdAt: `${today}T12:00:00.000Z`, daySpendAtEntry: 0, note: null, ...extra });
const account = (extra: Partial<AccountInput> = {}): AccountInput => ({
  id: "a", name: "Conta", clientId: "c", clientName: "Cliente Ficticio", currency: "BRL", platformId: "act_1", today, fresh: true, lastSyncedAt: null,
  spendByDate: spend, settings: { ...DEFAULT_SETTINGS, paymentMode: "PREPAID" }, snapshot: null, entries: [], localDate: (iso) => iso.slice(0, 10), ...extra,
});
const at = (amount: number, extra: Partial<AccountInput> = {}) => position(account({ entries: [reading(amount)], ...extra }));
const now = new Date(`${today}T15:00:00Z`);
const asPast = (events: ReturnType<typeof eventsFor>, time = now): PastEvent[] => events.map((e) => ({ kind: e.kind, dedupeKey: e.dedupeKey, occurredAt: time.toISOString() }));

describe("autonomia e faixas", () => {
  it("4 / 2,9 / 1,9 / 0,9 / 0 dias", () => {
    expect([400, 290, 190, 90, 0].map((v) => at(v).band)).toEqual([null, "LOW_3D", "LOW_2D", "LOW_1D", "DEPLETED"]);
    expect(at(290).autonomyDays).toBe(2.9);
    expect(alertFor(at(90))).toMatchObject({ type: "LOW_BALANCE", context_key: "a:LOW_1D", severity: "CRITICAL" });
    expect(alertFor(at(0))!.message).toContain("Confira no Gerenciador");
  });
  it("gasto zero não gera autonomia nem alerta", () => {
    const p = at(50, { spendByDate: {} });
    expect([p.autonomyDays, p.band, p.note]).toEqual([null, null, "Sem consumo recente: autonomia não calculada."]);
  });
  it("saldo desconhecido e pós-pago sem limite ficam indisponíveis", () => {
    expect(position(account())).toMatchObject({ available: null, source: "UNAVAILABLE", band: null });
    const post = position(account({ settings: { ...DEFAULT_SETTINGS, paymentMode: "POSTPAID" }, entries: [reading(10)] }));
    expect(post).toMatchObject({ available: null, band: null });
  });
  it("limite de gastos informado pela Meta é dado verificado", () => {
    const p = position(account({ settings: DEFAULT_SETTINGS, snapshot: { isPrepay: false, spendCap: 1000, amountSpent: 850, amountDue: 30, accountStatus: 1, syncedAt: now.toISOString() } }));
    expect(p).toMatchObject({ mode: "POSTPAID", available: 150, source: "VERIFIED", basis: "LIMITE", band: "LOW_2D" });
  });
});

describe("estimativa", () => {
  it("desconta o consumo posterior à leitura, soma recargas e nunca desconta o dia duas vezes", () => {
    const p = position(account({
      spendByDate: { ...spend, [today]: 80 },
      entries: [reading(500, { daySpendAtEntry: 50 }), reading(200, { id: "rc", kind: "RECHARGE", occurredAt: `${today}T13:00:00.000Z` })],
    }));
    expect([p.consumedSinceReading, p.available, p.source]).toEqual([30, 670, "ESTIMATED"]);
  });
  it("recarga anterior à última leitura já está no saldo lido", () => {
    expect(position(account({ entries: [reading(200, { id: "rc", kind: "RECHARGE", occurredAt: `${today}T08:00:00.000Z` }), reading(300)] })).available).toBe(300);
  });
  it("impostos aceleram o consumo e dias sem veiculação adiam o esgotamento", () => {
    expect(at(290, { settings: { ...DEFAULT_SETTINGS, paymentMode: "PREPAID", surchargePct: 20 } }).autonomyDays).toBe(2.42);
    // 16/12/2026 é quarta: quinta (4) sem veiculação
    const p = at(190, { settings: { ...DEFAULT_SETTINGS, paymentMode: "PREPAID", offWeekdays: [4] }, spendByDate: Object.fromEntries(Object.entries(spend).filter(([d]) => new Date(`${d}T12:00:00Z`).getUTCDay() !== 4)) });
    expect([p.dailyAverage, p.autonomyDays, p.depletionDate]).toEqual([100, 2.9, "2026-12-18"]);
  });
});

describe("eventos", () => {
  it("um por faixa, salto gera só o mais grave, melhora não repete", () => {
    const first = eventsFor(at(90), [], now);
    expect(first.map((e) => e.kind)).toEqual(["LOW_1D"]);
    expect(eventsFor(at(90), asPast(first), now)).toEqual([]);
    expect(eventsFor(at(190), asPast(first), now)).toEqual([]);
    expect(eventsFor(at(0), asPast(first), now).map((e) => e.kind)).toEqual(["DEPLETED"]);
  });
  it("recarga resolve e rearma", () => {
    const low = asPast(eventsFor(at(90), [], now));
    const recharge = reading(900, { id: "rc", kind: "RECHARGE", occurredAt: `${today}T13:00:00.000Z` });
    const resolved = eventsFor(position(account({ entries: [reading(90), recharge] })), low, now);
    expect(resolved.map((e) => e.kind)).toEqual(["RESOLVED"]);
    const again = eventsFor(at(90), [...low, ...asPast(resolved, new Date(`${today}T16:00:00Z`))], now);
    expect(again.map((e) => e.kind)).toEqual(["LOW_1D"]);
    expect(again[0].dedupeKey).not.toBe(low[0].dedupeKey);
  });
  it("lembrete só se configurado e crítico; dado desatualizado não gera nada", () => {
    const low = asPast(eventsFor(at(90), [], now));
    const later = new Date(now.getTime() + 7 * 3_600_000);
    const remind = { settings: { ...DEFAULT_SETTINGS, paymentMode: "PREPAID" as const, reminderHours: 6 } };
    expect(eventsFor(at(90), low, later)).toEqual([]);
    expect(eventsFor(at(90, remind), low, later).map((e) => e.kind)).toEqual(["REMINDER"]);
    expect(eventsFor(at(0, { fresh: false }), [], now)).toEqual([]);
  });
  it("carteira separa risco e sem saldo confiável", () => {
    const r = portfolio([at(0), at(290), position(account()), at(90, { fresh: false })]);
    expect([r.under3.length, r.under1.length, r.depleted.length, r.unreliable.length]).toEqual([2, 1, 1, 2]);
  });
});

describe("entradas", () => {
  it("valores e horários", () => {
    expect(["1.234,56", "R$ 500", "1.500", "1500.50", "-20", ""].map(parseAmount)).toEqual([1234.56, 500, 1500, 1500.5, -20, undefined]);
    expect(zonedToUtc("2026-12-16T09:30", "America/Sao_Paulo").toISOString()).toBe("2026-12-16T12:30:00.000Z");
  });
  it("Meta: centavos viram reais e limite 0 significa sem limite", () => {
    expect(normalizeFunding({ spend_cap: "0", amount_spent: "12345", balance: "500", currency: "BRL" }, "BRL")).toMatchObject({ spend_cap: null, amount_spent: 123.45, amount_due: 5, is_prepay: null });
  });
});

describe("cliente da Meta", () => {
  it("sem permissão para is_prepay_account, busca os demais campos", async () => {
    const urls: string[] = [];
    const client = new MetaMarketingClient({ accessToken: "ficticio", fetchImpl: (async (input: string | URL) => {
      urls.push(String(input));
      return String(input).includes("is_prepay_account")
        ? new Response(JSON.stringify({ error: { message: "permission", code: 200 } }), { status: 403 })
        : new Response(JSON.stringify({ spend_cap: "1000" }), { status: 200 });
    }) as typeof fetch });
    await expect(client.getAccountFunding("1")).resolves.toEqual({ spend_cap: "1000" });
    expect(urls).toHaveLength(2);
  });
});
