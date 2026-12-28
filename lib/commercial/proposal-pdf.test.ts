// @vitest-environment node
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dealSchema } from "@/lib/commercial/schemas";
import { buildProposal } from "@/lib/commercial/proposal";
import { renderProposalPdf } from "@/lib/commercial/proposal-pdf";

// PROPOSAL_OUT=<arquivo> grava o exemplo sintético para revisão visual.
describe("PDF da proposta", () => {
  it("gera entre 5 e 8 páginas", async () => {
    const deal = dealSchema.parse({
      clientName: "Exemplo Sintético — Móveis Planejados", niches: ["Móveis planejados"], solution: "PERFORMANCE",
      modules: ["traffic", "creatives", "landing_page", "sales_structure"],
      objective: "Aumentar o número de orçamentos qualificados com capacidade de entrega.",
      diagnosisSummary: "Dados fictícios: os contatos chegam por indicação e redes sociais, sem registro de origem nem prazo de resposta definido. A oportunidade está em organizar a aquisição e acompanhar do primeiro contato ao orçamento aprovado.",
      months: 6, monthlyFee: 2500, setupFee: 0, discount: 1500, discountReason: "Decisão na reunião com pagamento programado.", credit: 0, signal: 1000,
      installments: 6, paymentMethod: "Pix ou cartão, conforme condições do contrato.", validityHours: 24, taxRate: 0.06, gatewayRate: 0.04,
      monthlyDirectCost: 100, founderHoursPerMonth: 4, hourRate: 75, setupDirectCost: 0, targetMargin: 0.7, exceptionReason: null,
      simulation: { mediaInvestment: 3000, extraCosts: 0, cpl: 60, conversionRate: 0.08, capacitySales: 6, avgTicket: 8000, contributionMargin: 0.4, source: "cenário ilustrativo, sem dados de cliente real" },
    });
    const pdf = await renderProposalPdf(buildProposal(deal, "2027-01-04T12:00:00Z", 1));
    if (process.env.PROPOSAL_OUT) writeFileSync(process.env.PROPOSAL_OUT, pdf);
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(pages).toBeGreaterThanOrEqual(5);
    expect(pages).toBeLessThanOrEqual(8);
  }, 60000);
});
