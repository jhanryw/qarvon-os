import { describe, expect, it } from "vitest";
import { computeScenarios, emptyAssumptions, type Assumptions } from "@/lib/growth/engine";
import { buildReportModel, CAVEATS } from "@/lib/growth/report";
import { renderGrowthReportPdf } from "@/lib/growth/report-pdf";
import type { Benchmark } from "@/lib/growth/benchmarks";

const base: Assumptions = { ...emptyAssumptions("INVESTMENT"), mediaInvestment: 10000, agencyFee: 2000, extraCommercialCosts: 1000, cpl: 20, qualificationRate: 0.4, schedulingRate: 0.5,
  showRate: 0.7, closeRate: 0.2, avgTicket: 3000, contributionMargin: 0.5, capacitySales: 10 };
const set = { CONSERVATIVE: { ...base, closeRate: 0.1 }, BASE: base, OPTIMISTIC: { ...base, closeRate: 0.3 } };
const bm = (o: Partial<Benchmark>): Benchmark => ({ id: "b", niche: "N", sub_niche: null, platform: "Meta", region: null, objective: null, period_start: "2026-11-01", period_end: "2026-11-30", metric: "CPL", value: "20",
  metric_definition: "gasto ÷ contatos", source_kind: "CLIENT_CAMPAIGN", source: "Qarvon OS · formulário sofa-premium", reference_date: "2026-12-01", sample_size: 120, confidence: "MEDIUM", is_demo: false, archived_at: null,
  origin_class: "OS_CLIENT_DEMAND", currency: "BRL", lead_definition: null, public_approved: false, import_ref: { counts: { spend: "9999.99" }, form_slug: "sofa-premium" }, ...o });
const input = (benchmarks: Benchmark[], over = {}) => ({ name: "Diagnóstico", companyName: "Empresa Teste", createdAt: "2026-12-10T12:00:00Z", revision: 2, engineVersion: "growth-1.1.0", purpose: "CLIENT_DEMAND",
  recommendations: "Priorizar o fechamento\n\nRevisar o script", scenarios: set, results: computeScenarios(set), benchmarks, ...over });
const flat = (m: unknown) => JSON.stringify(m);

describe("relatório comercial", () => {
  const m = buildReportModel(input([bm({}), bm({ id: "c", origin_class: "OS_B2B_ACQUISITION", metric: "CPL", value: "777", source: "Qarvon OS · formulário b2b-interno" }), bm({ id: "d", origin_class: "EXTERNAL_MARKET", source_kind: "MARKET_RESEARCH", source: "Pesquisa X 2026", import_ref: null })]));
  it("traz diagnóstico, cenários, capacidade, economia, ressalvas e recomendações editáveis", () => {
    expect(m.diagnosis[0]).toMatch(/14 venda/);
    expect(m.scenarioTable.header).toEqual(["Indicador", "Conservador", "Base", "Otimista"]);
    expect(m.capacity.join(" ")).toMatch(/ultrapassa/);
    expect(m.economics.find(([k]) => k === "CAC completo estimado")?.[1]).toMatch(/928,57/);
    expect(m.caveats).toEqual(CAVEATS);
    expect(m.recommendations).toEqual(["Priorizar o fechamento", "Revisar o script"]);
    expect(m.company).toBe("Empresa Teste");
  });
  it("não vaza dados internos: B2B omitido, OS agregado sem slug/gasto/contagens", () => {
    const t = flat(m);
    expect(t).not.toMatch(/777|b2b-interno|sofa-premium|9999|import_ref|form_slug/);
    expect(m.sources.some((s) => /Dados operacionais agregados da Qarvon/.test(s))).toBe(true);
    expect(m.sources.some((s) => /Pesquisa X 2026/.test(s))).toBe(true);
    expect(m.sources).toHaveLength(2);
  });
  it("sem benchmarks: declara premissas manuais; dados ausentes aparecem como indisponível", () => {
    const e = buildReportModel(input([], { scenarios: { ...set, BASE: { ...base, agencyFee: null } }, results: computeScenarios({ ...set, BASE: { ...base, agencyFee: null } }) }));
    expect(e.sources[0]).toMatch(/informadas manualmente/);
    expect(e.economics.find(([k]) => k === "CAC completo estimado")?.[1]).toBe("indisponível");
  });
  it("usa os resultados salvos (preserva o que foi apresentado), não recalcula", () => {
    const saved = computeScenarios(set);
    const frozen = { ...saved, BASE: { ...saved.BASE, sales: 99, contractedRevenue: 1 } };
    expect(buildReportModel(input([], { results: frozen })).diagnosis[0]).toMatch(/99 venda/);
  });
  it("modo meta descreve investimento necessário", () => {
    const t = { ...base, mode: "TARGET" as const, mediaInvestment: null, targetRevenue: 60000 };
    const s = { CONSERVATIVE: t, BASE: t, OPTIMISTIC: t };
    expect(buildReportModel(input([], { scenarios: s, results: computeScenarios(s) })).diagnosis[0]).toMatch(/Para a meta de .*60\.000/);
  });
  it("gera um PDF válido", async () => {
    const pdf = await renderGrowthReportPdf(m);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(2000);
  });
});
