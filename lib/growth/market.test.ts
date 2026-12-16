import { describe, expect, it } from "vitest";
import { computeProjection, emptyAssumptions, type Assumptions } from "@/lib/growth/engine";
import type { Benchmark } from "@/lib/growth/benchmarks";
import { assumptionsFrom, forNiche, isStale, pickFor, scenariosFrom } from "@/lib/growth/select";
import { searchNiches } from "@/lib/growth/niches";
import { buildImport, parseImport, toCsv } from "@/lib/growth/import";

// valores fictícios, apenas para teste
const bm = (p: Partial<Benchmark>): Benchmark => ({
  id: Math.random().toString(36), niche: "Nicho T", sub_niche: null, platform: null, region: null, objective: null, period_start: null, period_end: null,
  metric: "CPL", value: "30", metric_definition: "d", source_kind: "MARKET_RESEARCH", source: "teste", reference_date: "2026-11-01", sample_size: null, confidence: "LOW",
  is_demo: false, archived_at: null, origin_class: "EXTERNAL_MARKET", currency: "BRL", lead_definition: null, import_ref: null, public_approved: false, ...p,
});
const base: Assumptions = { ...emptyAssumptions(), mediaInvestment: 3000, avgTicket: 15000 };

describe("preenchimento automático", () => {
  const refs = [bm({ value: "30", value_low: "20", value_high: "50" }), bm({ metric: "LEAD_TO_SALE", value: "0.02" }), bm({ platform: "Google Ads", value: "60" })];
  it("investimento + ticket bastam quando há CPL e conversão global", () => {
    const p = pickFor(forNiche(refs, ["nicho t"]), "Meta", "LEAD");
    const r = computeProjection({ ...base, ...assumptionsFrom(p) });
    expect([r.leads, r.sales, r.contractedRevenue, r.roas, r.cacMedia, r.qualified]).toEqual([100, 2, 30000, 10, 1500, null]);
  });
  it("não usa referência de outra plataforma nem de outra moeda ou finalidade", () => {
    expect(pickFor(refs, "Google", "LEAD").cost?.value).toBe("60");
    expect(forNiche([bm({ currency: "USD" }), bm({ origin_class: "OS_B2B_ACQUISITION" })], ["Nicho T"])).toEqual([]);
  });
  it("não aplica taxa de lead sobre custo por conversa", () => {
    const p = pickFor([bm({ metric: "COST_PER_CONVERSATION", value: "4" }), bm({ metric: "LEAD_TO_SALE", value: "0.1" })], "Meta", "CONVERSATION");
    expect([p.entry, p.rates]).toEqual(["CONVERSATION", []]);
  });
  it("cenários usam a faixa da referência", () => {
    const p = pickFor(refs, "Meta", "LEAD");
    const set = scenariosFrom({ ...base, ...assumptionsFrom(p) }, [p.cost!, ...p.rates]);
    expect([set.CONSERVATIVE.cpl, set.BASE.cpl, set.OPTIMISTIC.cpl]).toEqual([50, 30, 20]);
    expect(set.CONSERVATIVE.conversionRate).toBeCloseTo(0.016);
  });
  it("Meta + Google: cada canal com a sua verba", () => {
    const r = computeProjection({ ...base, conversionRate: 0.01, channels: [{ platform: "Meta", share: 0.5, cpl: 15 }, { platform: "Google", share: 0.5, cpl: 50 }] });
    expect(r.channels).toEqual([{ platform: "Meta", media: 1500, leads: 100 }, { platform: "Google", media: 1500, leads: 30 }]);
    expect([r.leads, r.sales]).toEqual([130, 1.3]);
  });
  it("meta inversa com conversão global e ROI só com custos completos", () => {
    const t = computeProjection({ ...emptyAssumptions("TARGET"), targetRevenue: 30000, avgTicket: 15000, cpl: 30, conversionRate: 0.02 });
    expect([t.salesWholeNeeded, t.leads, t.mediaInvestment, t.roi]).toEqual([2, 100, 3000, null]);
    expect(computeProjection({ ...base, cpl: 30, conversionRate: 0.02, contributionMargin: 0.5, agencyFee: 1500, extraCommercialCosts: 500 }).roi).toBe(2);
  });
  it("referência vencida", () => expect(isStale({ reference_date: "2025-01-01" }, new Date("2026-12-16"))).toBe(true));
});

describe("nichos e importação", () => {
  const niches = [{ name: "Cirurgia plástica", slug: "cirurgia-plastica", category: "Medicina", synonyms: ["cirurgião plástico"] }];
  it("busca por sinônimo sem acento", () => expect(searchNiches(niches, "cirurgiao")).toHaveLength(1));
  const header = "niche;category;metric;value;value_low;value_high;source;reference_date;metric_definition";
  it("CSV: ponto médio marcado, taxa em %, sinônimo canonizado, erros por linha", () => {
    const rows = buildImport(parseImport(`${header}\ncirurgião plástico;;CPL;;20;40;"Fonte; X";2026-11-01;d\nCirurgia plástica;;LEAD_TO_SALE;2,5;;;F;2026-11-01;d\nOutro;;CPL;10;;;F;2026-11-01;d\nCirurgia plástica;;CPL;;;;F;2026-11-01;d`), niches);
    expect(rows[0].payload).toMatchObject({ niche: "Cirurgia plástica", value: 30, is_midpoint: true, source: "Fonte; X" });
    expect(rows[1].payload).toMatchObject({ value: 0.025 });
    expect(rows.slice(2).map((r) => !!r.error)).toEqual([true, true]);
  });
  it("exportação reimportável e sem fórmula de planilha", () => {
    const csv = toCsv([{ niche: "Cirurgia plástica", metric: "LEAD_TO_SALE", value: "0.025", source: "=HYPERLINK(1)", reference_date: "2026-11-01", metric_definition: "d" }]);
    expect(csv).toContain("'=HYPERLINK");
    expect(buildImport(parseImport(csv), niches)[0].payload).toMatchObject({ value: 0.025 });
  });
});
