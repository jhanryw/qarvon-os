// @vitest-environment node
// Regressões de B04–B07 (docs/2027-IMPLEMENTATION-BACKLOG.md). O banco falso
// APLICA os filtros, para que um filtro ausente faça o teste falhar.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));
const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const metrics = await import("@/lib/finance/metrics");
const { computeMrr, sumMoney, sumOpenBalance } = await import("@/lib/finance/calculations");

type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      const chain: Record<string, unknown> = {};
      const add = (predicate: (row: Row) => boolean) => (filters.push(predicate), chain);
      Object.assign(chain, {
        select: () => chain,
        eq: (c: string, v: unknown) => add((r) => r[c] === v),
        is: (c: string, v: unknown) => add((r) => (r[c] ?? null) === v),
        in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
        lt: (c: string, v: string) => add((r) => String(r[c]) < v),
        lte: (c: string, v: string) => add((r) => String(r[c]) <= v),
        gte: (c: string, v: string) => add((r) => String(r[c]) >= v),
        then: (resolve: (value: unknown) => void) => {
          const data = (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
          resolve({ data, error: null, count: data.length });
        },
      });
      return chain;
    },
  };
}

const org = { organization_id: "org-1" };

beforeEach(() => {
  getTenantContext.mockResolvedValue({ organizationId: "org-1", organization: { timezone: "America/Sao_Paulo" } });
});

describe("B04 — receita por categoria", () => {
  const line = (categoryId: string, amount: number, categoryName = "Tráfego") => ({
    group: "GROSS_REVENUE" as const,
    categoryId,
    categoryName,
    amount,
  });
  const summarize = (lines: unknown[]) => metrics.summarizeRevenueByCategory({ lines } as never);

  it("soma linhas repetidas da mesma categoria (100 + 50 = 150)", () => {
    expect(summarize([line("a", 100), line("a", 50)])).toEqual([{ categoryId: "a", categoryName: "Tráfego", amount: 150 }]);
  });
  it("mantém separadas categorias com o mesmo nome e IDs diferentes", () => {
    expect(summarize([line("a", 100), line("b", 50)]).map((r) => [r.categoryId, r.amount])).toEqual([
      ["a", 100],
      ["b", 50],
    ]);
  });
  it("devolve vazio sem linhas de receita", () => {
    expect(summarize([])).toEqual([]);
    expect(summarize([{ ...line("a", 10), group: "DIRECT_COST" }])).toEqual([]);
  });
  it("preserva valores negativos e precisão de centavos", () => {
    expect(summarize([line("a", 0.1), line("a", 0.2)])[0].amount).toBe(0.3);
    expect(summarize([line("a", 100), line("a", -30.55)])[0].amount).toBe(69.45);
    expect(sumMoney(["0.10", "0.20"])).toBe(0.3);
  });
  it("total por categoria fecha com a receita bruta da DRE; sem categoria fica pendente", async () => {
    const receivable = (id: string, category_id: string | null, amount: string) => ({
      ...org, id, category_id, amount, contract_id: null, client_id: "c", competence_date: "2026-01-10", status: "PAID",
    });
    createClient.mockResolvedValue(
      fakeDb({
        financial_categories: [{ ...org, id: "a", name: "Tráfego", dre_group: "GROSS_REVENUE" }],
        receivables: [receivable("1", "a", "100.00"), receivable("2", "a", "50.00"), receivable("3", null, "7.00")],
      }),
    );
    const dre = await metrics.getDre({ from: "2026-01-01", to: "2026-01-31" });
    const total = sumMoney(metrics.summarizeRevenueByCategory(dre).map((r) => r.amount));
    expect(total).toBe(dre.grossRevenue);
    expect(total).toBe(150);
    expect(dre.pendingClassificationRevenue).toBe(7);
  });
});

describe("B05 — vencidos", () => {
  const title = (due_date: string, status: string, amount: string, payments: Row[] = []) => ({
    ...org, due_date, status, amount, payments,
  });

  for (const [label, table, fn] of [
    ["recebíveis", "receivables", metrics.getOverdueReceivables],
    ["pagáveis", "payables", metrics.getOverduePayables],
  ] as const) {
    it(`${label}: só saldo em aberto de títulos anteriores a hoje`, async () => {
      createClient.mockResolvedValue(
        fakeDb({
          [table]: [
            title("2026-01-09", "PARTIALLY_PAID", "1000.00", [
              { amount: "400.00", reversed_at: null },
              { amount: "250.00", reversed_at: "2026-01-05T00:00:00Z" },
            ]),
            title("2026-01-10", "PENDING", "500.00"), // vence hoje
            title("2026-01-11", "PENDING", "500.00"),
            title("2026-01-01", "PAID", "900.00"),
            title("2026-01-01", "CANCELLED", "900.00"),
          ],
        }),
      );
      await expect(fn("2026-01-10")).resolves.toBe(600);
    });
  }

  it("pagamento a maior nunca reduz o saldo de outro título", () => {
    expect(
      sumOpenBalance([
        { amount: "100.00", payments: [{ amount: "100.01", reversed_at: null }] },
        { amount: "50.00", payments: null },
      ]),
    ).toBe(50);
  });
});

describe("B06 — saldo de caixa", () => {
  const account = (id: string, initial_balance: string, active: boolean) => ({ ...org, id, initial_balance, active });
  const payment = (financial_account_id: string, amount: string, paid_at: string, reversed_at: string | null = null) => ({
    ...org, financial_account_id, amount, paid_at, reversed_at,
  });
  const db = () =>
    fakeDb({
      financial_accounts: [account("ativa", "1000.00", true), account("inativa", "200.00", false)],
      receivable_payments: [
        payment("ativa", "300.00", "2026-01-05"),
        payment("inativa", "50.00", "2026-02-05"),
        payment("ativa", "999.00", "2026-01-06", "2026-01-07T00:00:00Z"),
      ],
      payable_payments: [
        payment("inativa", "250.00", "2026-01-20"),
        payment("ativa", "888.00", "2026-01-06", "2026-01-07T00:00:00Z"),
      ],
    });

  it("inclui contas inativas e ignora estornos", async () => {
    createClient.mockResolvedValue(db());
    await expect(metrics.getCashBalance("2026-12-31")).resolves.toBe(1300);
  });
  it("calcula o saldo histórico na data pedida", async () => {
    createClient.mockResolvedValue(db());
    await expect(metrics.getCashBalance("2026-01-31")).resolves.toBe(1250);
  });
  it("conta encerrada sem saldo contribui com zero", async () => {
    createClient.mockResolvedValue(
      fakeDb({
        financial_accounts: [account("x", "100.00", false)],
        payable_payments: [payment("x", "100.00", "2026-01-02")],
      }),
    );
    await expect(metrics.getCashBalance("2026-12-31")).resolves.toBe(0);
  });
  it("filtro de contas vale para saldo inicial e movimentações", async () => {
    createClient.mockResolvedValue(db());
    await expect(metrics.getCashBalance("2026-12-31", { accountIds: ["inativa"] })).resolves.toBe(0);
  });
  it("receita recebida e despesa paga ignoram estornos", async () => {
    createClient.mockResolvedValue(db());
    const period = { from: "2026-01-01", to: "2026-12-31" };
    await expect(metrics.getReceivedRevenue(period)).resolves.toBe(350);
    await expect(metrics.getPaidExpenses(period)).resolves.toBe(250);
  });
});

describe("B07 — MRR", () => {
  const contract = (over: Partial<Parameters<typeof computeMrr>[0][number]> = {}) => ({
    id: "k1", renewed_from_contract_id: null, client_id: "c1", billing_type: "RECURRING" as const, status: "ACTIVE", monthly_value: "100.00",
    starts_at: "2026-01-01", ends_at: "2026-06-30", ...over,
  });

  it.each([
    ["vigente", {}, "2026-03-01", 100],
    ["no primeiro dia", {}, "2026-01-01", 100],
    ["no último dia", {}, "2026-06-30", 100],
    ["futuro", {}, "2025-12-31", 0],
    ["vencido ainda ACTIVE", {}, "2026-07-01", 0],
    ["sem fim", { ends_at: null }, "2030-01-01", 100],
    ["sem início", { starts_at: null }, "2026-03-01", 100],
    ["rescindido", { status: "TERMINATED" }, "2026-03-01", 0],
    ["expirado", { status: "EXPIRED" }, "2026-03-01", 0],
    ["minuta", { status: "DRAFT" }, "2026-03-01", 0],
    ["avulso", { billing_type: "ONE_TIME" as const }, "2026-03-01", 0],
  ])("contrato %s", (_label, over, asOf, expected) => {
    expect(computeMrr([contract(over)], asOf)).toBe(expected);
  });

  it("permite excluir clientes (futuras contas internas)", () => {
    expect(computeMrr([contract(), contract({ id: "k2", client_id: "interna" })], "2026-03-01", new Set(["interna"]))).toBe(100);
  });

  it("usa hoje no fuso da organização, não em UTC", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-01T01:00:00Z")); // 30/06 22h em São Paulo
    createClient.mockResolvedValue(fakeDb({ contracts: [{ ...org, ...contract() }] }));
    await expect(metrics.getMrr()).resolves.toBe(100);
    vi.useRealTimers();
  });
});

describe("B22 — renovação", () => {
  const base = { billing_type: "RECURRING" as const, status: "ACTIVE", client_id: "c1" };
  const antigo = { ...base, id: "a", renewed_from_contract_id: null, monthly_value: "100.00", starts_at: "2026-01-01", ends_at: "2026-06-15" };
  const novo = { ...base, id: "n", renewed_from_contract_id: "a", monthly_value: "120.00", starts_at: "2026-06-15", ends_at: null };

  it("no dia da virada o MRR conta só o contrato novo", () => {
    expect(computeMrr([antigo, novo], "2026-06-15")).toBe(120);
  });
  it("antes do início da renovação vale o anterior", () => {
    expect(computeMrr([antigo, novo], "2026-06-14")).toBe(100);
  });
  it("renovação em minuta não substitui o anterior", () => {
    expect(computeMrr([antigo, { ...novo, status: "DRAFT" }], "2026-06-15")).toBe(100);
  });
});
