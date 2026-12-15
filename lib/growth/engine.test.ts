import { describe, expect, it } from "vitest";
import { computeProjection, computeScenarios, emptyAssumptions, explainDifferences, ENGINE_VERSION, type Assumptions } from "@/lib/growth/engine";
import { assumptionsSchema } from "@/lib/growth/schema";

const base: Assumptions = {
  ...emptyAssumptions("INVESTMENT"), mediaInvestment: 10000, agencyFee: 2000, extraCommercialCosts: 1000, cpl: 20, qualificationRate: 0.4,
  schedulingRate: 0.5, showRate: 0.7, closeRate: 0.2, avgTicket: 3000, contributionMargin: 0.5, currentRevenue: 70000,
};

describe("projeção por investimento (cálculo manual: 500→200→100→70→14 vendas)", () => {
  const r = computeProjection(base);
  it("funil", () => expect([r.leads, r.qualified, r.scheduled, r.attended, r.sales]).toEqual([500, 200, 100, 70, 14]));
  it("receita contratada; realizada e recebida indisponíveis sem premissa", () => {
    expect(r.contractedRevenue).toBe(42000);
    expect([r.realizedRevenue, r.receivedCash]).toEqual([null, null]);
    expect(r.projectedTotalRevenue).toBe(112000);
  });
  it("CAC mídia e completo", () => expect([r.cacMedia, r.cacFull]).toEqual([714.29, 928.57]));
  it("ROAS, margem incremental e resultado após custos", () => expect([r.roas, r.contributionMargin, r.netResult]).toEqual([4.2, 21000, 8000]));
  it("ponto de equilíbrio e CPL máximo sustentável", () => {
    expect([r.breakEvenSales, r.breakEvenSalesWhole, r.maxSustainableCpl]).toEqual([8.6667, 9, 32.31]);
    // no CPL máximo o resultado é zero
    const z = computeProjection({ ...base, cpl: 420000 / 13000 });
    expect(Math.abs(z.netResult ?? 99)).toBeLessThan(0.5);
  });
  it("realizado e recebido só com premissa explícita", () => {
    const x = computeProjection({ ...base, realizedShare: 0.5, receivedShare: 0.25 });
    expect([x.contractedRevenue, x.realizedRevenue, x.receivedCash]).toEqual([42000, 21000, 10500]);
  });
  it("capacidade", () => {
    const c = computeProjection({ ...base, capacitySales: 10 });
    expect(c.overCapacity).toBe(true);
    expect(c.maxRevenueWithinCapacity).toBe(30000);
    expect(c.warnings.some((w) => w.code === "OVER_CAPACITY")).toBe(true);
    expect(computeProjection({ ...base, capacitySales: 20 }).overCapacity).toBe(false);
  });
  it("gargalo = menor taxa", () => expect(r.bottlenecks[0]).toEqual({ stage: "Fechamento", rate: 0.2 }));
  it("vendas inteiras prováveis", () => expect(computeProjection({ ...base, mediaInvestment: 11000 }).salesWholeFloor).toBe(15));
  it("versão do motor", () => expect(r.version).toBe(ENGINE_VERSION));
});

describe("cálculo inverso por meta", () => {
  const t = { ...base, mode: "TARGET" as const, mediaInvestment: null };
  it("meta incremental: 60.000 ÷ 3.000 = 20 vendas → 714,29 leads → R$ 14.285,71", () => {
    const r = computeProjection({ ...t, targetRevenue: 60000, targetKind: "INCREMENTAL" });
    expect([r.salesWholeNeeded, r.leads, r.mediaInvestment, r.sales]).toEqual([20, 714.29, 14285.71, 20]);
  });
  it("meta total desconta a receita atual", () => {
    const r = computeProjection({ ...t, targetRevenue: 100000, targetKind: "TOTAL" });
    expect([r.salesWholeNeeded, r.contractedRevenue]).toEqual([10, 30000]);
  });
  it("meta total já atingida: investimento zero e aviso", () => {
    const r = computeProjection({ ...t, targetRevenue: 60000, targetKind: "TOTAL" });
    expect(r.mediaInvestment).toBe(0);
    expect(r.warnings.some((w) => w.code === "TARGET_ALREADY_MET")).toBe(true);
  });
  it("venda fracionária: 3,33 esperadas, 4 inteiras", () => {
    const r = computeProjection({ ...t, targetRevenue: 10000, targetKind: "INCREMENTAL" });
    expect([r.sales, r.salesWholeNeeded]).toEqual([3.3333, 4]);
  });
  it("meta total sem receita atual: indisponível", () => {
    const r = computeProjection({ ...t, currentRevenue: null, targetRevenue: 100000, targetKind: "TOTAL" });
    expect([r.mediaInvestment, r.salesWholeNeeded]).toEqual([null, null]);
  });
  it("meta acima da capacidade alerta", () => {
    const r = computeProjection({ ...t, targetRevenue: 60000, capacitySales: 12 });
    expect(r.overCapacity).toBe(true);
  });
});

describe("premissas ausentes e taxas zero", () => {
  it("sem CPL: nada é inventado", () => {
    const r = computeProjection({ ...base, cpl: null });
    expect([r.leads, r.sales, r.contractedRevenue, r.cacMedia, r.roas, r.netResult]).toEqual([null, null, null, null, null, null]);
  });
  it("sem honorários: CAC completo indisponível, CAC de mídia disponível", () => {
    const r = computeProjection({ ...base, agencyFee: null });
    expect([r.cacMedia, r.cacFull, r.netResult]).toEqual([714.29, null, null]);
  });
  it("taxa de fechamento zero: sem divisão por zero", () => {
    const r = computeProjection({ ...base, closeRate: 0 });
    expect([r.sales, r.cacMedia, r.cacFull]).toEqual([0, null, null]);
    expect(r.warnings.some((w) => w.code === "ZERO_RATE")).toBe(true);
    expect(r.netResult).toBe(-13000);
  });
  it("meta com taxa zero é inalcançável (indisponível)", () => {
    const r = computeProjection({ ...base, mode: "TARGET", mediaInvestment: null, targetRevenue: 60000, closeRate: 0 });
    expect(r.mediaInvestment).toBeNull();
  });
  it("margem zero: ponto de equilíbrio indisponível", () => expect(computeProjection({ ...base, contributionMargin: 0 }).breakEvenSales).toBeNull());
  it("investimento zero: sem ROAS", () => expect(computeProjection({ ...base, mediaInvestment: 0 }).roas).toBeNull());
});

describe("cenários", () => {
  const set = { CONSERVATIVE: { ...base, closeRate: 0.1, cpl: 30 }, BASE: base, OPTIMISTIC: { ...base, closeRate: 0.3, cpl: 15 } };
  it("calcula cada cenário só com as premissas dele", () => {
    const r = computeScenarios(set);
    expect([r.CONSERVATIVE.sales, r.BASE.sales, r.OPTIMISTIC.sales]).toEqual([4.6667, 14, 28]);
  });
  it("explica exatamente as variáveis diferentes", () => expect(explainDifferences(set).map((d) => d.key).sort()).toEqual(["closeRate", "cpl"]));
  it("cenários iguais: nenhuma diferença", () => expect(explainDifferences({ CONSERVATIVE: base, BASE: base, OPTIMISTIC: base })).toEqual([]));
});

describe("validação de servidor", () => {
  it.each([
    [{ ...base, closeRate: 1.5 }], [{ ...base, closeRate: -0.1 }], [{ ...base, mediaInvestment: -1 }], [{ ...base, cpl: 0 }],
    [{ ...base, avgTicket: Number.NaN }], [{ ...base, avgTicket: Infinity }], [{ ...base, extra: 1 }],
  ])("rejeita %#", (v) => expect(assumptionsSchema.safeParse(v).success).toBe(false));
  it("aceita premissas nulas (ausentes)", () => expect(assumptionsSchema.safeParse(emptyAssumptions()).success).toBe(true));
});

describe("C2 — ressalvas e alavancas", () => {
  it("sempre avisa que o prazo de conversão não está incorporado", () => {
    for (const d of [null, 60]) {
      const r = computeProjection({ ...base, conversionDays: d });
      expect(r.conversionModeled).toBe(false);
      expect(r.warnings.some((w) => w.code === "CONVERSION_NOT_MODELED")).toBe(true);
    }
  });
  it("alavancas medidas pelo impacto recalculado no resultado (cálculo manual)", () => {
    const l = Object.fromEntries(computeProjection(base).levers.map((x) => [x.key, x.benefit]));
    expect(l.closeRate).toBe(5250);
    expect(l.qualificationRate).toBe(2625);
    expect(l.cpl).toBe(2333.33);
    expect(l.schedulingRate).toBe(2100);
    expect(l.avgTicket).toBe(2100);
    expect(l.showRate).toBe(1500);
    expect(computeProjection(base).levers[0].key).toBe("closeRate");
  });
  it("taxa em 100% não gera alavanca; sem dado não gera alavanca", () => {
    expect(computeProjection({ ...base, closeRate: 1 }).levers.some((x) => x.key === "closeRate")).toBe(false);
    expect(computeProjection({ ...base, cpl: null }).levers).toEqual([]);
  });
  it("modo meta compara a mídia necessária (menos é melhor)", () => {
    const r = computeProjection({ ...base, mode: "TARGET", mediaInvestment: null, targetRevenue: 60000 });
    expect(r.levers[0].metric).toBe("mediaInvestment");
    expect(r.levers.every((x) => x.benefit > 0)).toBe(true);
  });
});
