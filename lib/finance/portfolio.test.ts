import { describe, expect, it } from "vitest";
import { computePortfolio, type PortfolioClient } from "@/lib/finance/portfolio";

const client = (id: string, extra: Partial<PortfolioClient> = {}): PortfolioClient => ({
  id, name: id, status: "ACTIVE", segment: "Saúde", isInternal: false, relationshipStartedAt: "2025-01-01", ...extra,
});
const record = (id: string, amount: string, cac: string | null = null) => ({
  client_id: id, historical_amount: amount, cutoff_date: "2027-01-01", source: "s", notes: null, created_at: "", acquisition_cost: cac,
});
const receipt = (clientId: string, amount: string, split: Array<{ category: string; amount: string }>, titleAmount = amount) => ({
  clientId, amount, paidAt: "2027-02-01", split, titleAmount,
});

const data = computePortfolio({
  today: "2027-03-01",
  clients: [client("a"), client("semHistorico"), client("novo", { relationshipStartedAt: "2027-01-10" }),
    client("saiu", { status: "CHURNED", segment: null }), client("interna", { isInternal: true })],
  records: [record("a", "1000", "200"), record("saiu", "300"), record("interna", "9999")],
  receipts: [
    receipt("a", "100", [{ category: "Social", amount: "60" }, { category: "Tráfego", amount: "40" }]),
    receipt("novo", "50", []),
  ],
  contracts: [{ client_id: "saiu", status: "TERMINATED", billing_type: "RECURRING", starts_at: "2025-01-01", ends_at: "2026-01-01" }],
  events: [],
  revenue: [{ clientId: "a", amount: "300" }, { clientId: null, amount: "100" }, { clientId: "interna", amount: "999" }],
  revenueFrom: "2026-04-01",
});

describe("LTV da carteira", () => {
  it("quem não tem histórico completo fica fora da média, não vira zero", () => {
    expect(data.accumulatedActive).toEqual({ value: 1150, sample: 2, population: 3 });
    expect(data.averageActive.value).toBe(575);
  });
  it("separa encerrados e exclui internas", () => {
    expect(data.averageChurned).toEqual({ value: 300, sample: 1, population: 1 });
    expect(data.tenureChurned.months).toBe(12);
  });
  it("modalidade rateia sem repetir receita e informa a cobertura", () => {
    expect(data.byService.rows).toEqual([{ name: "Social", amount: 60 }, { name: "Tráfego", amount: 40 }]);
    expect(data.byService).toMatchObject({ attributed: 100, total: 150 });
  });
  it("concentração ignora contas internas", () => {
    expect(data.concentration).toMatchObject({ total: 400, top5Share: 0.75, noClientShare: 0.25 });
  });
  it("LTV/CAC só com CAC registrado", () => {
    expect(data.ltvCac).toEqual({ value: 5.5, sample: 1, population: 4 });
  });
});
