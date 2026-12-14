// @vitest-environment node
//
// node (não jsdom): mutations.ts importa "server-only" via
// lib/supabase/server.ts — mesmo motivo de lib/team/mutations.test.ts.
// Cobre especificamente a correção de atomicidade de pagamentos
// parciais (registerReceivablePayment/registerPayablePayment agora
// delegam para RPCs — a transação/lock em si já foi validada com um
// teste de concorrência real em Postgres local descartável, não aqui).
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  registerReceivablePayment,
  registerPayablePayment,
  reverseReceivablePayment,
  reversePayablePayment,
  setRecurringExpenseTemplateActive,
  setFinancialAccountActive,
  setFinancialCategoryActive,
  setCostCenterActive,
  generateReceivablesForOrganization,
  generatePayablesForOrganization,
} = await import("@/lib/finance/mutations");

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
});

// Cliente fake cobrindo as duas consultas que
// generateReceivablesForOrganization sempre faz (contracts, depois
// upsert em receivables) e, quando há receivables com contract_id, a
// cadeia de writeReceivableCategorySplits (contract_services /
// client_services / service_types / receivable_category_splits) —
// sempre sem rateio salvo nestes testes (foco é o filtro de vigência
// starts_at/ends_at, não o rateio em si, já coberto em outro teste).
function fakeFinanceClient(contracts: unknown[], insertedReceivables: unknown[]) {
  return {
    from(table: string) {
      if (table === "contracts") {
        return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: contracts, error: null }) }) }) };
      }
      if (table === "receivables") {
        return { upsert: () => ({ select: () => Promise.resolve({ data: insertedReceivables, error: null }) }) };
      }
      if (table === "contract_services" || table === "client_services" || table === "service_types") {
        return { select: () => ({ eq: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) };
      }
      if (table === "receivable_category_splits") {
        return { insert: () => Promise.resolve({ error: null }) };
      }
      throw new Error(`tabela inesperada no teste: ${table}`);
    },
  };
}

function ymd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

describe("generateReceivablesForOrganization — vigência contratual (starts_at/ends_at)", () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();

  it("não gera mensalidade para contrato RECURRING cujo ends_at já passou (mês anterior)", async () => {
    const pastMonth = new Date(year, month - 1, 1);
    const contract = {
      id: "c1",
      billing_type: "RECURRING",
      monthly_value: "500.00",
      total_value: null,
      billing_day: 5,
      starts_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth() - 1, 1),
      ends_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth(), 28),
      client_id: "client-1",
    };
    const supabase = fakeFinanceClient([contract], []);

    const result = await generateReceivablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 0 });
  });

  it("não gera mensalidade antecipada para contrato RECURRING cujo starts_at é no mês seguinte", async () => {
    const futureMonth = new Date(year, month + 1, 1);
    const contract = {
      id: "c2",
      billing_type: "RECURRING",
      monthly_value: "500.00",
      total_value: null,
      billing_day: 5,
      starts_at: ymd(futureMonth.getFullYear(), futureMonth.getMonth(), 1),
      ends_at: null,
      client_id: "client-1",
    };
    const supabase = fakeFinanceClient([contract], []);

    const result = await generateReceivablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 0 });
  });

  it("gera mensalidade inteira do mês quando o contrato começa ou termina NO MEIO do mês vigente", async () => {
    const contract = {
      id: "c3",
      billing_type: "RECURRING",
      monthly_value: "500.00",
      total_value: null,
      billing_day: 5,
      starts_at: ymd(year, month, 10),
      ends_at: ymd(year, month, 20),
      client_id: "client-1",
    };
    const insertedReceivables = [{ id: "r1", contract_id: "c3", amount: "500.00" }];
    const supabase = fakeFinanceClient([contract], insertedReceivables);

    const result = await generateReceivablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 1 });
  });

  it("retorna created: 0 sem chamar upsert/splits quando todos os contratos são filtrados pela vigência", async () => {
    const pastMonth = new Date(year, month - 1, 1);
    const contract = {
      id: "c4",
      billing_type: "RECURRING",
      monthly_value: "500.00",
      total_value: null,
      billing_day: 5,
      starts_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth() - 2, 1),
      ends_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth(), 1),
      client_id: "client-1",
    };
    const upsert = vi.fn();
    const supabase = {
      from(table: string) {
        if (table === "contracts") {
          return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: [contract], error: null }) }) }) };
        }
        upsert();
        throw new Error(`não deveria consultar a tabela ${table} quando não há linhas a inserir`);
      },
    };

    const result = await generateReceivablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 0 });
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("generatePayablesForOrganization — vigência da despesa recorrente (starts_at/ends_at)", () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInCurrentMonth = new Date(year, month + 1, 0).getDate();

  function fakePayablesClient(templates: unknown[], insertedPayables: unknown[]) {
    return {
      from(table: string) {
        if (table === "recurring_expense_templates") {
          return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: templates, error: null }) }) }) };
        }
        if (table === "payables") {
          return { upsert: () => ({ select: () => Promise.resolve({ data: insertedPayables, error: null }) }) };
        }
        throw new Error(`tabela inesperada no teste: ${table}`);
      },
    };
  }

  it("gera a conta quando a despesa recorrente começa no fim do mês vigente (dias 29-31)", async () => {
    if (daysInCurrentMonth < 29) return; // mês sem dia 29 (fevereiro em ano não-bissexto) — pula o cenário
    const template = {
      id: "t1",
      supplier_name: "Fornecedor X",
      category_id: null,
      cost_center_id: null,
      amount: "300.00",
      due_day: 5,
      starts_at: ymd(year, month, daysInCurrentMonth),
      ends_at: null,
    };
    const supabase = fakePayablesClient([template], [{ id: "p1" }]);

    const result = await generatePayablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 1, revenueCreated: 0 });
  });

  it("não gera a conta para despesa recorrente cujo ends_at já passou (mês anterior)", async () => {
    const pastMonth = new Date(year, month - 1, 1);
    const template = {
      id: "t2",
      supplier_name: "Fornecedor Y",
      category_id: null,
      cost_center_id: null,
      amount: "300.00",
      due_day: 5,
      starts_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth() - 1, 1),
      ends_at: ymd(pastMonth.getFullYear(), pastMonth.getMonth(), 28),
    };
    const supabase = fakePayablesClient([template], []);

    const result = await generatePayablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 0, revenueCreated: 0 });
  });

  it("não gera a conta antecipadamente para despesa recorrente cujo starts_at é no mês seguinte", async () => {
    const futureMonth = new Date(year, month + 1, 1);
    const template = {
      id: "t3",
      supplier_name: "Fornecedor Z",
      category_id: null,
      cost_center_id: null,
      amount: "300.00",
      due_day: 5,
      starts_at: ymd(futureMonth.getFullYear(), futureMonth.getMonth(), 1),
      ends_at: null,
    };
    const supabase = fakePayablesClient([template], []);

    const result = await generatePayablesForOrganization("org-1", supabase as never);

    expect(result).toEqual({ created: 0, revenueCreated: 0 });
  });
});

describe("registerReceivablePayment", () => {
  it("chama a RPC register_receivable_payment com os argumentos corretos e devolve a conta atualizada", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "rec-1", status: "PARTIALLY_PAID" }, error: null });
    createClient.mockResolvedValue({ rpc });

    const result = await registerReceivablePayment({
      receivableId: "11111111-1111-4111-8111-111111111111",
      financialAccountId: "22222222-2222-4222-8222-222222222222",
      amount: 50,
      paidAt: "2026-01-10",
      note: "parcela 1",
    });

    expect(rpc).toHaveBeenCalledWith("register_receivable_payment", {
      p_receivable_id: "11111111-1111-4111-8111-111111111111",
      p_financial_account_id: "22222222-2222-4222-8222-222222222222",
      p_amount: 50,
      p_paid_at: "2026-01-10",
      p_note: "parcela 1",
    });
    expect(result).toEqual({ id: "rec-1", status: "PARTIALLY_PAID" });
  });

  it("mapeia QARVON_PAYMENT_EXCEEDS_AMOUNT para PAYMENT_EXCEEDS_AMOUNT", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "QARVON_PAYMENT_EXCEEDS_AMOUNT" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      registerReceivablePayment({
        receivableId: "11111111-1111-4111-8111-111111111111",
        financialAccountId: "22222222-2222-4222-8222-222222222222",
        amount: 999,
        paidAt: "2026-01-10",
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_AMOUNT" });
  });

  it("mapeia QARVON_RECEIVABLE_CANCELLED para RECEIVABLE_CANCELLED", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "QARVON_RECEIVABLE_CANCELLED" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      registerReceivablePayment({
        receivableId: "11111111-1111-4111-8111-111111111111",
        financialAccountId: "22222222-2222-4222-8222-222222222222",
        amount: 10,
        paidAt: "2026-01-10",
      }),
    ).rejects.toMatchObject({ code: "RECEIVABLE_CANCELLED" });
  });
});

describe("registerPayablePayment", () => {
  it("chama a RPC register_payable_payment com os argumentos corretos", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "pay-1", status: "PAID" }, error: null });
    createClient.mockResolvedValue({ rpc });

    const result = await registerPayablePayment({
      payableId: "33333333-3333-4333-8333-333333333333",
      financialAccountId: "22222222-2222-4222-8222-222222222222",
      amount: 100,
      paidAt: "2026-01-10",
    });

    expect(rpc).toHaveBeenCalledWith("register_payable_payment", {
      p_payable_id: "33333333-3333-4333-8333-333333333333",
      p_financial_account_id: "22222222-2222-4222-8222-222222222222",
      p_amount: 100,
      p_paid_at: "2026-01-10",
      p_note: null,
    });
    expect(result).toEqual({ id: "pay-1", status: "PAID" });
  });

  it("mapeia QARVON_PAYMENT_EXCEEDS_AMOUNT para PAYMENT_EXCEEDS_AMOUNT", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "QARVON_PAYMENT_EXCEEDS_AMOUNT" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      registerPayablePayment({
        payableId: "33333333-3333-4333-8333-333333333333",
        financialAccountId: "22222222-2222-4222-8222-222222222222",
        amount: 999,
        paidAt: "2026-01-10",
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_AMOUNT" });
  });
});

// Estorno (migration 20261209140000) — nunca apaga o pagamento, só marca
// reversed_at/reversed_by; a recomputação real do status a partir da
// soma dos pagamentos não estornados já foi validada em Postgres local
// descartável (docs/DECISIONS.md #70/#71), aqui cobre-se só a chamada à
// RPC e o mapeamento de erro.
describe("reverseReceivablePayment", () => {
  it("chama a RPC reverse_receivable_payment com o id do pagamento e devolve a conta atualizada", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "rec-1", status: "PENDING" }, error: null });
    createClient.mockResolvedValue({ rpc });

    const result = await reverseReceivablePayment({
      paymentId: "44444444-4444-4444-8444-444444444444",
    });

    expect(rpc).toHaveBeenCalledWith("reverse_receivable_payment", {
      p_payment_id: "44444444-4444-4444-8444-444444444444",
    });
    expect(result).toEqual({ id: "rec-1", status: "PENDING" });
  });

  it("mapeia QARVON_PAYMENT_ALREADY_REVERSED para PAYMENT_ALREADY_REVERSED", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "QARVON_PAYMENT_ALREADY_REVERSED" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      reverseReceivablePayment({ paymentId: "44444444-4444-4444-8444-444444444444" }),
    ).rejects.toMatchObject({ code: "PAYMENT_ALREADY_REVERSED" });
  });
});

describe("reversePayablePayment", () => {
  it("chama a RPC reverse_payable_payment com o id do pagamento e devolve a conta atualizada", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "pay-1", status: "PENDING" }, error: null });
    createClient.mockResolvedValue({ rpc });

    const result = await reversePayablePayment({
      paymentId: "55555555-5555-4555-8555-555555555555",
    });

    expect(rpc).toHaveBeenCalledWith("reverse_payable_payment", {
      p_payment_id: "55555555-5555-4555-8555-555555555555",
    });
    expect(result).toEqual({ id: "pay-1", status: "PENDING" });
  });

  it("mapeia QARVON_PAYMENT_ALREADY_REVERSED para PAYMENT_ALREADY_REVERSED", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "QARVON_PAYMENT_ALREADY_REVERSED" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      reversePayablePayment({ paymentId: "55555555-5555-4555-8555-555555555555" }),
    ).rejects.toMatchObject({ code: "PAYMENT_ALREADY_REVERSED" });
  });
});

describe("setRecurringExpenseTemplateActive", () => {
  it("atualiza active e devolve o template, isolado pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const single = vi.fn().mockResolvedValue({ data: { id: "66666666-6666-4666-8666-666666666601", active: false }, error: null });
    const select = vi.fn(() => ({ single }));
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const update = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ update }));
    createClient.mockResolvedValue({ from });

    const result = await setRecurringExpenseTemplateActive({ templateId: "66666666-6666-4666-8666-666666666601", active: false });

    expect(from).toHaveBeenCalledWith("recurring_expense_templates");
    expect(update).toHaveBeenCalledWith({ active: false });
    expect(eqId).toHaveBeenCalledWith("id", "66666666-6666-4666-8666-666666666601");
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
    expect(result).toEqual({ id: "66666666-6666-4666-8666-666666666601", active: false });
  });

  it("lança NOT_FOUND quando o template não existe nesta organização", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const single = vi.fn().mockResolvedValue({ data: null, error: null });
    const select = vi.fn(() => ({ single }));
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const update = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ update }));
    createClient.mockResolvedValue({ from });

    await expect(
      setRecurringExpenseTemplateActive({ templateId: "66666666-6666-4666-8666-666666666601", active: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

// Mesmo padrão de setRecurringExpenseTemplateActive para os três novos
// cadastros financeiros (Etapa 5 — nunca excluir conta/categoria/centro
// de custo já usados em lançamentos; desativar é suficiente e seguro).
describe("setFinancialAccountActive / setFinancialCategoryActive / setCostCenterActive", () => {
  function fakeToggleClient(table: string, result: { data: unknown; error: unknown }) {
    const single = vi.fn().mockResolvedValue(result);
    const select = vi.fn(() => ({ single }));
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const update = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ update }));
    return { from, update, eqId, eqOrg, table };
  }

  it("desativa uma conta financeira isolada pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const client = fakeToggleClient("financial_accounts", {
      data: { id: "66666666-6666-4666-8666-666666666611", active: false },
      error: null,
    });
    createClient.mockResolvedValue(client);

    const result = await setFinancialAccountActive({ financialAccountId: "66666666-6666-4666-8666-666666666611", active: false });

    expect(client.from).toHaveBeenCalledWith("financial_accounts");
    expect(client.update).toHaveBeenCalledWith({ active: false });
    expect(result).toEqual({ id: "66666666-6666-4666-8666-666666666611", active: false });
  });

  it("devolve NOT_FOUND quando a categoria financeira não existe na organização", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    createClient.mockResolvedValue(fakeToggleClient("financial_categories", { data: null, error: null }));

    await expect(
      setFinancialCategoryActive({ financialCategoryId: "66666666-6666-4666-8666-666666666612", active: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("reativa um centro de custo", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const client = fakeToggleClient("cost_centers", { data: { id: "66666666-6666-4666-8666-666666666613", active: true }, error: null });
    createClient.mockResolvedValue(client);

    const result = await setCostCenterActive({ costCenterId: "66666666-6666-4666-8666-666666666613", active: true });

    expect(client.from).toHaveBeenCalledWith("cost_centers");
    expect(result).toEqual({ id: "66666666-6666-4666-8666-666666666613", active: true });
  });
});

describe("B08 — competência da geração no timezone da organização", () => {
  it("usa o mês local na virada do ano", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T01:00:00Z")); // 31/12/2026 22h em Fortaleza
    try {
      const upsert = vi.fn(() => ({ select: async () => ({ data: [], error: null }) }));
      const rows = [
        { id: "t1", supplier_name: "X", category_id: null, cost_center_id: null, amount: "10.00", due_day: 5, starts_at: "2026-01-01", ends_at: null },
      ];
      const supabase = {
        from: (table: string) =>
          table === "payables"
            ? { upsert }
            : { select: () => ({ eq: () => ({ eq: async () => ({ data: rows, error: null }) }) }) },
      };
      await generatePayablesForOrganization("org-1", supabase as never, "America/Fortaleza");
      expect(upsert).toHaveBeenCalledWith(
        [expect.objectContaining({ competence_date: "2026-12-01", due_date: "2026-12-05" })],
        expect.anything(),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
