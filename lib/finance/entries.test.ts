import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: vi.fn() }));

import { accountBalances, cashFlow, type CashMovement } from "@/lib/finance/calculations";
import { entryStatus } from "@/lib/finance/entries";
import { createEntrySchema, transferSchema } from "@/lib/finance/entry-schemas";

const account = { id: "a", initial_balance: "100", opening_balance: "1000", opening_date: "2027-01-01" };
const moves: CashMovement[] = [
  { accountId: "a", date: "2026-12-31", amount: "50", sign: 1 },
  { accountId: "a", date: "2027-01-01", amount: "0.10", sign: 1 },
  { accountId: "a", date: "2027-01-02", amount: "0.20", sign: 1 },
];

describe("saldo de abertura", () => {
  it("a partir da abertura não soma de novo o que é anterior a ela", () => {
    expect(accountBalances([account], moves, "2027-01-31").get("a")).toBe(1000.3);
  });
  it("antes da abertura mantém o histórico intacto", () => {
    expect(accountBalances([account], moves, "2026-12-31").get("a")).toBe(150);
  });
  it("sem abertura, comportamento anterior", () => {
    expect(accountBalances([{ id: "a", initial_balance: "100" }], moves, "2027-01-31").get("a")).toBe(150.3);
  });
  it("transferência não altera o total", () => {
    const accounts = [account, { id: "b", initial_balance: "0" }];
    const balances = accountBalances(
      accounts,
      [
        { accountId: "a", date: "2027-01-05", amount: "300", sign: -1 },
        { accountId: "b", date: "2027-01-05", amount: "300", sign: 1 },
      ],
      "2027-01-31",
    );
    expect([balances.get("a"), balances.get("b")]).toEqual([700, 300]);
  });
});

describe("fluxo de caixa", () => {
  it("separa realizado, projetado e atrasado", () => {
    const flow = cashFlow(
      ["2027-01", "2027-02"],
      [{ direction: "IN", date: "2027-01-03", amount: "10" }],
      [
        { direction: "OUT", date: "2027-01-02", open: 7 },
        { direction: "OUT", date: "2027-02-02", open: 5 },
      ],
      "2027-01-10",
    );
    expect(flow.months[0]).toMatchObject({ realizedIn: 10, projectedOut: 0 });
    expect(flow.months[1].projectedOut).toBe(5);
    expect(flow.late).toEqual({ in: 0, out: 7 });
  });
});

describe("lançamentos", () => {
  const base = {
    type: "EXPENSE",
    description: "Software",
    categoryId: "11111111-1111-4111-8111-111111111111",
    clientId: "",
    amount: "10.50",
    competenceDate: "2027-01-01",
    dueDate: "2027-01-05",
    status: "PENDING",
    requestId: "22222222-2222-4222-8222-222222222222",
  };
  it("cliente e fornecedor são opcionais", () => {
    expect(createEntrySchema.parse(base).clientId).toBeNull();
  });
  it("liquidado exige conta e data efetiva", () => {
    expect(createEntrySchema.safeParse({ ...base, status: "PAID" }).success).toBe(false);
  });
  it("agendado exige data e continua em aberto quando ela passa", () => {
    expect(createEntrySchema.safeParse({ ...base, status: "SCHEDULED" }).success).toBe(false);
    const row = { status: "PENDING" as const, due_date: "2027-01-05", scheduled_for: "2027-01-05" };
    expect(entryStatus(row, "2027-01-05")).toBe("SCHEDULED");
    expect(entryStatus(row, "2027-01-06")).toBe("OVERDUE");
  });
  it("rejeita transferência para a mesma conta", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(transferSchema.safeParse({ fromAccountId: id, toAccountId: id, amount: 1, transferredAt: "2027-01-01" }).success).toBe(false);
  });
});

import { accountBreakdown, projectedCash } from "@/lib/finance/calculations";

describe("A3 — composição do saldo por conta", () => {
  const acc = [{ id: "a", initial_balance: "100", opening_balance: "1000", opening_date: "2027-01-01" }];
  const mv: CashMovement[] = [
    { accountId: "a", date: "2026-12-20", amount: "999", sign: 1, kind: "RECEIPT" }, // anterior à abertura: ignorado
    { accountId: "a", date: "2027-01-05", amount: "300.10", sign: 1, kind: "RECEIPT" },
    { accountId: "a", date: "2027-01-06", amount: "50", sign: -1, kind: "PAYMENT" },
    { accountId: "a", date: "2027-01-07", amount: "20", sign: 1, kind: "TRANSFER_IN" },
    { accountId: "a", date: "2027-01-08", amount: "10", sign: -1, kind: "TRANSFER_OUT" },
  ];
  it("soma dos componentes = saldo de accountBalances", () => {
    const b = accountBreakdown(acc, mv, "2027-01-31").get("a")!;
    expect(b).toMatchObject({ opening: 1000, receipts: 300.1, payments: 50, transfersIn: 20, transfersOut: 10 });
    expect(b.balance).toBe(accountBalances(acc, mv, "2027-01-31").get("a"));
  });
  it("caixa projetado parte do saldo de hoje e ignora meses passados", () => {
    expect(projectedCash([{ month: "2026-12", projectedIn: 5, projectedOut: 0 }, { month: "2027-01", projectedIn: 100, projectedOut: 40 }], 500, "2027-01-10")).toEqual([null, 560]);
  });
});
