// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const {
  getContractedFutureRevenue,
  getDre,
  getClientProfitability,
  getCompetenceRevenue,
  getCompetenceExpenses,
  getReceivedRevenue,
} = await import("@/lib/finance/metrics");

function fakeContractsClient(rows: unknown[]) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
  };
  return { from: () => chain };
}

// Tabelas por nome, cada uma contando quantas vezes foi consultada — usado
// para provar que getDre/getClientProfitability/getCompetenceRevenue/
// getCompetenceExpenses não duplicam leitura de receivables/payables
// internamente (auditoria de performance, fase 2: as quatro compartilham
// getPeriodFinancialRows em vez de 3 SELECTs redundantes cada uma em
// receivables e em payables).
function fakeFinancialTablesClient(data: {
  receivables?: unknown[];
  payables?: unknown[];
  financial_categories?: unknown[];
  receivable_category_splits?: unknown[];
  clients?: unknown[];
}) {
  const callsByTable = new Map<string, number>();
  function chainFor(table: string) {
    const rows = (data as Record<string, unknown[] | undefined>)[table] ?? [];
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      lte: () => chain,
      in: () => chain,
      is: () => chain,
      then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
    };
    return chain;
  }
  return {
    from: (table: string) => {
      callsByTable.set(table, (callsByTable.get(table) ?? 0) + 1);
      return chainFor(table);
    },
    callsByTable,
  };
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

describe("getPeriodFinancialRows (consulta compartilhada)", () => {
  const period = { from: "2026-01-01", to: "2026-01-31" };

  it("getCompetenceRevenue consulta receivables exatamente uma vez", async () => {
    const client = fakeFinancialTablesClient({
      receivables: [{ id: "r1", amount: "100.00", category_id: null, contract_id: null, client_id: "c1" }],
      payables: [],
    });
    createClient.mockResolvedValue(client);

    const total = await getCompetenceRevenue(period);

    expect(total).toBe(100);
    expect(client.callsByTable.get("receivables")).toBe(1);
  });

  it("getCompetenceExpenses consulta payables exatamente uma vez", async () => {
    const client = fakeFinancialTablesClient({
      receivables: [],
      payables: [{ amount: "40.00", category_id: null, client_id: null }],
    });
    createClient.mockResolvedValue(client);

    const total = await getCompetenceExpenses(period);

    expect(total).toBe(40);
    expect(client.callsByTable.get("payables")).toBe(1);
  });

  it("getDre consulta receivables e payables exatamente uma vez cada (não duplica a leitura usada por outras métricas)", async () => {
    const client = fakeFinancialTablesClient({
      receivables: [{ id: "r1", amount: "100.00", category_id: "cat-rev", contract_id: null, client_id: "c1" }],
      payables: [{ amount: "30.00", category_id: "cat-cost", client_id: "c1" }],
      financial_categories: [
        { id: "cat-rev", name: "Serviços", dre_group: "GROSS_REVENUE" },
        { id: "cat-cost", name: "Equipe", dre_group: "DIRECT_COST" },
      ],
    });
    createClient.mockResolvedValue(client);

    const dre = await getDre(period);

    expect(dre.grossRevenue).toBe(100);
    expect(dre.directCosts).toBe(30);
    // Antes da fase 2 da auditoria, getDre fazia sua PRÓPRIA consulta a
    // receivables/payables (redundante com getCompetenceRevenue/
    // getCompetenceExpenses/getClientProfitability quando chamadas juntas
    // no mesmo dashboard) — agora reusa getPeriodFinancialRows.
    expect(client.callsByTable.get("receivables")).toBe(1);
    expect(client.callsByTable.get("payables")).toBe(1);
  });

  it("getClientProfitability consulta receivables e payables exatamente uma vez cada", async () => {
    const client = fakeFinancialTablesClient({
      receivables: [{ id: "r1", amount: "200.00", category_id: null, contract_id: null, client_id: "c1" }],
      payables: [{ amount: "50.00", category_id: null, client_id: "c1" }],
      clients: [{ id: "c1", trade_name: "Cliente 1" }],
    });
    createClient.mockResolvedValue(client);

    const result = await getClientProfitability(period);

    expect(result).toEqual([
      { clientId: "c1", clientName: "Cliente 1", revenue: 200, directCosts: 50, contributionMargin: 150 },
    ]);
    expect(client.callsByTable.get("receivables")).toBe(1);
    expect(client.callsByTable.get("payables")).toBe(1);
  });
});

// Auditoria de performance (fase 4, frente A): indicadores financeiros
// não podem aceitar silenciosamente um resultado truncado pelo PostgREST
// (db-max-rows) — mesma classe de risco comprovada empiricamente na fase
// 3 para o tráfego pago, agora coberta por assertRowsNotTruncated em toda
// consulta de indicador sem paginação deste módulo.
describe("truncamento do PostgREST em indicadores financeiros", () => {
  it("getReceivedRevenue falha alto quando count exato é maior que as linhas recebidas", async () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      lte: () => chain,
      is: () => chain,
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: [{ amount: "10.00" }], error: null, count: 1500 }),
    };
    createClient.mockResolvedValue({ from: () => chain });

    await expect(getReceivedRevenue({ from: "2026-01-01", to: "2026-12-31" })).rejects.toThrow(/truncad/i);
  });

  it("getReceivedRevenue calcula normalmente quando count exato bate com as linhas recebidas", async () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      lte: () => chain,
      is: () => chain,
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: [{ amount: "10.00" }, { amount: "5.00" }], error: null, count: 2 }),
    };
    createClient.mockResolvedValue({ from: () => chain });

    const total = await getReceivedRevenue({ from: "2026-01-01", to: "2026-12-31" });
    expect(total).toBe(15);
  });
});
