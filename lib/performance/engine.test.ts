// Dados fictícios.
import { describe, expect, it } from "vitest";
import { alertsFor, classify, DEFAULT_SETTINGS, evaluate, isFresh, ownBenchmarks, summarize, windowRange, type Day, type Input, type Profile } from "@/lib/performance/engine";
import { shouldGenerate } from "@/lib/performance/report";
import { addDays } from "@/lib/meta-marketing/dates";
import type { Benchmark } from "@/lib/growth/benchmarks";

const now = new Date("2026-12-16T12:00:00Z"); // ontem = 2026-12-15 em São Paulo
const days = (entityId: string, n: number, spend: number, over: Partial<Day> = {}): Day[] =>
  Array.from({ length: n }, (_, i) => ({ entityId, date: addDays("2026-12-15", -i), spend, conversations: 0, leads: 0, purchases: 0, revenue: null, ...over }));
const account = { id: "a", clientId: "c", name: "Conta", currency: "BRL", timezone: "America/Sao_Paulo", lastSyncedAt: "2026-12-16T10:00:00Z", lastSyncStatus: "SUCCESS" as const };
const profile = (over: Partial<Profile> = {}): Profile => ({ id: "p", clientId: "c", adAccountId: null, label: "Varejo", resultKind: "CONVERSATIONS", nicheName: "Moda íntima", businessModel: null, region: null,
  benchmarkId: null, goalCost: null, goalRoas: null, goalSource: null, tolerancePct: null, criticalPct: null, minResults: null, active: true, ...over });
const bm = (value: string, over: Partial<Benchmark> = {}) => ({ id: "b", niche: "Moda íntima", metric: "COST_PER_CONVERSATION", value, platform: "Meta", currency: "BRL", is_demo: false, archived_at: null,
  origin_class: "EXTERNAL_MARKET", conversion_type: "CONVERSATION", confidence: "LOW", sample_size: null, reference_date: "2026-12-01", source: "Fictícia", ...over }) as Benchmark;
const input = (over: Partial<Input> = {}): Input => ({
  clients: [{ id: "c", name: "Cliente" }], accounts: [account],
  campaigns: [{ id: "k", accountId: "a", name: "Campanha", status: "ACTIVE", objective: "MESSAGES" }],
  adSets: [{ id: "s", campaignId: "k", accountId: "a", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP", promotedEvent: null }],
  adSetDays: days("s", 62, 50, { conversations: 5 }), accountDays: days("a", 62, 50), profiles: [profile()], links: [], benchmarks: [bm("8")], ...over,
});
const only = (i: Input, s = DEFAULT_SETTINGS) => evaluate(i, s, now).groups[0];

describe("classificação", () => {
  it("faixas de tolerância", () => {
    expect([-0.11, -0.1, 0.1, 0.11, 0.3, 0.31].map((v) => classify(v, 10, 30))).toEqual(["ABOVE", "WITHIN", "WITHIN", "BELOW", "BELOW", "CRITICAL"]);
  });
  it("WhatsApp: custo agregado, meta e mercado separados", () => {
    const g = only(input({ profiles: [profile({ goalCost: 7 })] })); // custo 10
    expect(g.windows.d7.current).toMatchObject({ spend: 350, results: 35, cost: 10 });
    expect(g.vsBenchmark).toMatchObject({ reference: 8, variationPct: 25, classification: "BELOW" });
    expect(g.vsGoal).toMatchObject({ reference: 7, classification: "CRITICAL" });
    expect(g.classification).toBe("CRITICAL");
    expect(g.windows.d7.vsHistory).toMatchObject({ variationPct: 0, classification: "WITHIN" });
    expect(g.preliminary).toBe(true); // 5 conversas ontem
  });
  it("sem meta usa o mercado; sem nenhum, dados insuficientes; fictício nunca serve", () => {
    expect(only(input({ benchmarks: [bm("12")] })).classification).toBe("ABOVE");
    expect(only(input({ benchmarks: [bm("8", { is_demo: true })] })).classification).toBe("INSUFFICIENT");
    expect(only(input({ benchmarks: [] })).reason).toContain("Sem meta nem referência");
  });
  it("amostra pequena e sem conversão", () => {
    const g = only(input({ adSetDays: days("s", 62, 50) }));
    expect(g).toMatchObject({ classification: "INSUFFICIENT", spendWithoutResult: true });
    expect(g.windows.d7.current.cost).toBeNull();
    expect(alertsFor([g])).toEqual([expect.objectContaining({ type: "SPEND_WITHOUT_RESULT" })]);
  });
  it("sincronização atrasada não vira zero nem classificação", () => {
    const e = evaluate(input({ accounts: [{ ...account, lastSyncedAt: "2026-12-15T10:00:00Z" }] }), DEFAULT_SETTINGS, now);
    expect(e.groups[0]).toMatchObject({ classification: "STALE", spendWithoutResult: false });
    expect(e.accounts[0].spendYesterday).toBeNull();
    expect(alertsFor(e.groups)).toEqual([]);
    expect(isFresh({ ...account, lastSyncStatus: "FAILED" }, now, 24)).toBe(false);
  });
  it("sem campanha ativa", () => {
    expect(only(input({ adSetDays: [], campaigns: [{ id: "k", accountId: "a", name: "C", status: "PAUSED", objective: null }] })).classification).toBe("NO_CAMPAIGN");
  });
  it("formulários e vendas, separados, sem contar o gasto duas vezes", () => {
    const e = evaluate(input({
      adSets: [...input().adSets, { id: "l", campaignId: "k", accountId: "a", optimizationGoal: "LEAD_GENERATION", destinationType: null, promotedEvent: null },
        { id: "v", campaignId: "k", accountId: "a", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: null, promotedEvent: "PURCHASE" },
        { id: "r", campaignId: "k", accountId: "a", optimizationGoal: "REACH", destinationType: null, promotedEvent: null }],
      adSetDays: [...input().adSetDays, ...days("l", 7, 20, { leads: 2 }), ...days("v", 7, 100, { purchases: 1, revenue: 400 }), ...days("r", 7, 10)],
      accountDays: days("a", 62, 180),
      profiles: [profile(), profile({ id: "p2", resultKind: "PURCHASES", goalRoas: 5, label: "Site" })],
    }), DEFAULT_SETTINGS, now);
    const kinds = Object.fromEntries(e.groups.map((g) => [g.kind, g]));
    expect(kinds.LEADS.windows.d7.current).toMatchObject({ results: 14, cost: 10 });
    expect(kinds.PURCHASES.windows.d7.current).toMatchObject({ results: 7, roas: 4, revenue: 2800 });
    expect(kinds.PURCHASES.vsGoal?.classification).toBe("BELOW"); // ROAS 20% abaixo
    expect(e.other).toEqual([expect.objectContaining({ spend7d: 70, spendYesterday: 10 })]);
    expect(summarize(e).spendYesterday).toEqual({ BRL: 180 });
  });
  it("campanha vinculada separa atacado e varejo", () => {
    const g = evaluate(input({
      profiles: [profile(), profile({ id: "w", label: "Atacado" })],
      links: [{ campaignId: "k", profileId: "w" }],
    }), DEFAULT_SETTINGS, now).groups;
    expect(g.find((x) => x.profileId === "w")!.campaigns).toHaveLength(1);
    expect(g.find((x) => x.profileId === "p")!.campaigns).toHaveLength(0);
  });
});

describe("vínculo antigo", () => {
  it("não usa modelo de outro cliente", () => {
    const g = evaluate(input({ profiles: [profile({ id: "x", clientId: "outro" })], links: [{ campaignId: "k", profileId: "x" }] }), DEFAULT_SETTINGS, now).groups;
    expect(g.find((x) => x.campaigns.length)!.profileId).toBeNull();
  });
});

describe("janelas, relatório e benchmark próprio", () => {
  it("períodos equivalentes", () => {
    expect(windowRange("d7", "2026-12-15").previous).toEqual({ since: "2026-12-02", until: "2026-12-08" });
    expect(windowRange("mtd", "2026-03-31").previous).toEqual({ since: "2026-02-01", until: "2026-02-28" });
  });
  it("relatório: no horário, uma vez, e completa o incompleto", () => {
    expect(shouldGenerate(null, "COMPLETE", "07:59", "08:00")).toBe(false);
    expect(shouldGenerate(null, "INCOMPLETE", "08:00", "08:00")).toBe(true);
    expect(shouldGenerate({ status: "COMPLETE" }, "COMPLETE", "09:00", "08:00")).toBe(false);
    expect(shouldGenerate({ status: "INCOMPLETE" }, "COMPLETE", "09:00", "08:00")).toBe(true);
  });
  it("só agrega com o mínimo de clientes distintos", () => {
    const g = only(input());
    const copies = [1, 2, 3].map((i) => ({ ...g, clientId: `c${i}`, accountIds: [`a${i}`] }));
    expect(ownBenchmarks(copies.slice(0, 2), DEFAULT_SETTINGS)).toEqual([]);
    expect(ownBenchmarks(copies, DEFAULT_SETTINGS)[0]).toMatchObject({ accounts: 3, cost: 10, median: 10, p25: null });
  });
});
