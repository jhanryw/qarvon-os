// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { getContractedFutureRevenue } = await import("@/lib/finance/metrics");

function fakeContractsClient(rows: unknown[]) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
  };
  return { from: () => chain };
}

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1" });
  createClient.mockReset();
});

describe("getContractedFutureRevenue", () => {
  it("soma monthly_value por cada mês-calendário do contrato dentro do horizonte selecionado", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "1000.00", total_value: null, starts_at: "2026-01-01", ends_at: "2026-12-31" },
      ]),
    );

    // Horizonte de 3 meses (jan-mar) — contrato vigente o ano todo, mas a
    // projeção nunca extrapola o horizonte pedido.
    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-03-31" });
    expect(total).toBe(3000);
  });

  it("nunca projeta um contrato de vigência indeterminada além do horizonte selecionado", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "500.00", total_value: null, starts_at: "2025-01-01", ends_at: null },
      ]),
    );

    // Horizonte de 2 meses — mesmo sem ends_at (vigência indeterminada),
    // o total nunca pode representar receita "para sempre".
    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-02-28" });
    expect(total).toBe(1000);
  });

  it("respeita o fim do contrato quando ele termina ANTES do fim do horizonte", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "200.00", total_value: null, starts_at: "2026-01-01", ends_at: "2026-02-15" },
      ]),
    );

    // Horizonte vai até junho, mas o contrato termina em fevereiro — só
    // jan e fev contam.
    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-06-30" });
    expect(total).toBe(400);
  });

  it("respeita o início do contrato quando ele começa DEPOIS do início do horizonte", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "300.00", total_value: null, starts_at: "2026-03-01", ends_at: "2026-12-31" },
      ]),
    );

    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-04-30" });
    expect(total).toBe(600); // só mar e abr
  });

  it("soma total_value de contrato ONE_TIME cujo starts_at cai dentro do horizonte", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "ONE_TIME", monthly_value: null, total_value: "5000.00", starts_at: "2026-02-10", ends_at: null },
      ]),
    );

    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-03-31" });
    expect(total).toBe(5000);
  });

  it("ignora contrato ONE_TIME cujo starts_at está fora do horizonte", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "ONE_TIME", monthly_value: null, total_value: "5000.00", starts_at: "2025-12-01", ends_at: null },
      ]),
    );

    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-03-31" });
    expect(total).toBe(0);
  });

  it("ignora contrato que já terminou antes do horizonte começar", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "100.00", total_value: null, starts_at: "2025-01-01", ends_at: "2025-12-31" },
      ]),
    );

    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-12-31" });
    expect(total).toBe(0);
  });

  it("soma múltiplos contratos independentemente", async () => {
    createClient.mockResolvedValue(
      fakeContractsClient([
        { billing_type: "RECURRING", monthly_value: "1000.00", total_value: null, starts_at: "2026-01-01", ends_at: "2026-12-31" },
        { billing_type: "ONE_TIME", monthly_value: null, total_value: "2000.00", starts_at: "2026-01-15", ends_at: null },
      ]),
    );

    const total = await getContractedFutureRevenue({ from: "2026-01-01", to: "2026-01-31" });
    expect(total).toBe(3000);
  });
});
