import { describe, expect, it } from "vitest";
import { computeScore, CRITERIA } from "@/lib/commercial/score";
import { computeDeal, type DealTerms } from "@/lib/commercial/pricing";
import { dealSchema, diagnosisSchema, type DealInput } from "@/lib/commercial/schemas";
import { buildProposal, simulate } from "@/lib/commercial/proposal";

const all = (g: number) => Object.fromEntries(CRITERIA.map((c) => [c.key, g]));

describe("score", () => {
  it("pesos somam 100", () => expect(CRITERIA.reduce((s, c) => s + c.weight, 0)).toBe(100));
  it.each([[3, 100, "PRIORITY"], [2, 66.7, "QUALIFIED"], [1, 33.3, "LOW"]])("nota %i", (g, score, band) =>
    expect(computeScore(all(g))).toMatchObject({ score, band }));
  it("impedimento sobrepõe a nota", () => expect(computeScore(all(3), ["IMPROPER_PROMISE"]).band).toBe("BLOCKED"));
  it("decisor ausente é pendência", () => expect(computeScore(all(3), ["NO_DECISION_MAKER"]).band).toBe("PENDING_DECISION_MAKER"));
  it("critério não avaliado é listado", () => expect(computeScore({ financial: 3 }).missing).toHaveLength(6));
});

const terms: DealTerms = {
  solution: "PERFORMANCE", months: 6, monthlyFee: 2500, setupFee: 0, discount: 0, discountReason: null, credit: 0, signal: 0, installments: 6,
  taxRate: 0.06, gatewayRate: 0.04, monthlyDirectCost: 100, founderHoursPerMonth: 4, hourRate: 75, setupDirectCost: 0, targetMargin: 0.7, exceptionReason: null,
};

describe("deal", () => {
  it("TCV, MRR, margem e preço mínimo", () => {
    const r = computeDeal(terms);
    expect(r.contractTotal).toBe(15000);
    expect(r.mrr).toBe(2500);
    expect(r.directCost).toBe(2400);
    expect(r.margin).toBeCloseTo(0.74, 5);
    expect(r.minimumPrice).toBe(12000); // 2400 / (1 - .10 - .70)
    expect(r.maxDiscount).toBe(3000);
    expect(r.canIssueProposal).toBe(true);
  });
  it("desconto exige contrapartida e respeita a margem", () => {
    expect(computeDeal({ ...terms, discount: 1500 }).blocking).toContain("DISCOUNT_WITHOUT_REASON");
    const r = computeDeal({ ...terms, discount: 4000, discountReason: "à vista" });
    expect(r.blocking).toContain("BELOW_TARGET_MARGIN");
    expect(computeDeal({ ...terms, discount: 4000, discountReason: "à vista", exceptionReason: "aprovado" }).canIssueProposal).toBe(true);
  });
  it("custo ausente não vira zero", () => {
    const r = computeDeal({ ...terms, hourRate: null });
    expect(r.margin).toBeNull();
    expect(r.blocking).toContain("COSTS_INCOMPLETE");
    expect(computeDeal({ ...terms, hourRate: null, exceptionReason: "x" }).canIssueProposal).toBe(false);
  });
  it("sem preço possível quando taxas + margem >= 100%", () => expect(computeDeal({ ...terms, taxRate: 0.3 }).issues).toContain("NO_PRICE_MEETS_TARGET"));
  it("piso de escopo", () => expect(computeDeal({ ...terms, monthlyFee: 1400 }).blocking).toContain("BELOW_SCOPE_FLOOR"));
  it("sinal é abatido e as parcelas fecham o total", () => {
    const r = computeDeal({ ...terms, signal: 1000, installments: 3 });
    expect(r.schedule.reduce((s, v) => s + v, 0)).toBeCloseTo(14000, 2);
    expect(computeDeal({ ...terms, signal: 20000 }).blocking).toContain("INVALID_AMOUNTS");
  });
});

const deal: DealInput = dealSchema.parse({
  clientName: "Empresa sintética", niches: ["Móveis planejados"], solution: "PERFORMANCE", modules: ["traffic", "creatives"],
  objective: "Gerar orçamentos qualificados", diagnosisSummary: "Atendimento sem registro.", months: 6, monthlyFee: 2500, setupFee: 0, discount: 0,
  discountReason: null, credit: 0, signal: 0, installments: 6, paymentMethod: "Pix", validityHours: 24, taxRate: 0.06, gatewayRate: 0.04,
  monthlyDirectCost: 100, founderHoursPerMonth: 4, hourRate: 75, setupDirectCost: 0, targetMargin: 0.7, exceptionReason: "SEGREDO-INTERNO",
  simulation: { mediaInvestment: 3000, extraCosts: 0, cpl: 60, conversionRate: 0.08, capacitySales: 6, avgTicket: 8000, contributionMargin: 0.4, source: "hipótese" },
});

describe("simulação e proposta", () => {
  it("reproduz o exemplo do Plano Diretor", () => {
    const r = simulate(deal, 2500);
    expect(r).toMatchObject({ leads: 50, sales: 4, servedRevenue: 32000, acquisitionCost: 5500, servedNetResult: 7300, cacFull: 1375, breakEvenSalesWhole: 2 });
    expect(r.roas).toBeCloseTo(10.6667, 3);
  });
  it("limita pela capacidade", () => {
    const r = simulate({ ...deal, simulation: { ...deal.simulation, capacitySales: 2 } }, 2500);
    expect(r.servedSales).toBe(2);
    expect(r.servedRevenue).toBe(16000);
    expect(r.overCapacity).toBe(true);
  });
  it("zero e ausência nunca geram NaN/Infinity", () => {
    for (const patch of [{ mediaInvestment: 0 }, { conversionRate: 0 }, { contributionMargin: 0 }, { capacitySales: 0 }, { cpl: null }]) {
      const json = JSON.stringify(simulate({ ...deal, simulation: { ...deal.simulation, ...patch } }, 2500));
      expect(json).not.toMatch(/NaN|Infinity/);
    }
  });
  it("proposta não vaza dado interno", () => {
    const json = JSON.stringify(buildProposal(deal, "2027-01-04T12:00:00Z", 1));
    for (const forbidden of ["SEGREDO-INTERNO", "margin\":0.7", "directCost", "minimumPrice", "hourRate", "taxRate", "reference"]) expect(json).not.toContain(forbidden);
  });
  it("aceita qualquer mercado e lead sem classificação", () => {
    expect(diagnosisSchema.parse({ grades: {}, segment: "Energia solar" }).segment).toBe("Energia solar");
    expect(diagnosisSchema.parse({ grades: {} }).niches).toEqual([]);
    expect(buildProposal({ ...deal, niches: [] }, "2027-01-04T12:00:00Z", 1).niches).toEqual([]);
  });
});
