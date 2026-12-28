import { MODULES, SOLUTIONS } from "@/lib/commercial/catalog";
import { computeDeal } from "@/lib/commercial/pricing";
import type { DealInput } from "@/lib/commercial/schemas";
import { computeProjection, emptyAssumptions, type Results } from "@/lib/growth/engine";

export function simulate(d: DealInput, monthlyFee: number): Results {
  const s = d.simulation;
  return computeProjection({
    ...emptyAssumptions("INVESTMENT"),
    mediaInvestment: s.mediaInvestment, agencyFee: monthlyFee, extraCommercialCosts: s.extraCosts ?? 0,
    cpl: s.cpl, conversionRate: s.conversionRate, capacitySales: s.capacitySales,
    avgTicket: s.avgTicket, contributionMargin: s.contributionMargin,
  });
}

// Modelo do CLIENTE: construído por lista positiva. Custos, margem, preço mínimo,
// preço por módulo e justificativas internas não têm como entrar aqui.
export function buildProposal(d: DealInput, createdAt: string, version: number) {
  const deal = computeDeal(d);
  const r = simulate(d, deal.mrr);
  const modules = MODULES.filter((m) => d.modules.includes(m.key));
  return {
    version,
    clientName: d.clientName,
    niches: d.niches,
    solution: SOLUTIONS[d.solution].name,
    recurring: SOLUTIONS[d.solution].recurring,
    issuedAt: createdAt,
    validUntil: new Date(new Date(createdAt).getTime() + d.validityHours * 3600_000).toISOString(),
    objective: d.objective,
    diagnosisSummary: d.diagnosisSummary,
    scope: modules.map((m) => ({ name: m.name, description: m.client, limit: m.limit })),
    months: d.months,
    total: deal.contractTotal,
    mrr: deal.mrr,
    setupFee: d.setupFee,
    condition: d.discount > 0 ? { regularTotal: deal.regularTotal, discount: d.discount, reason: d.discountReason ?? "" } : null,
    credit: d.credit,
    signal: d.signal,
    schedule: deal.schedule,
    paymentMethod: d.paymentMethod,
    simulation: {
      source: d.simulation.source,
      mediaInvestment: d.simulation.mediaInvestment,
      cpl: d.simulation.cpl,
      conversionRate: d.simulation.conversionRate,
      capacitySales: d.simulation.capacitySales,
      avgTicket: d.simulation.avgTicket,
      contributionMargin: d.simulation.contributionMargin,
      leads: r.leads,
      sales: r.servedSales,
      revenue: r.servedRevenue,
      investment: r.acquisitionCost,
      netContribution: r.servedNetResult,
      breakEvenSales: r.breakEvenSalesWhole,
      overCapacity: r.overCapacity === true,
      available: r.servedRevenue !== null,
    },
  };
}
export type ProposalModel = ReturnType<typeof buildProposal>;
