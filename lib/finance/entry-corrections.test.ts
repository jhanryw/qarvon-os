import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: vi.fn() }));

import { correctPayment, removeEntry, reversePayment, updateEntry } from "@/lib/finance/entries";

const id = "11111111-1111-4111-8111-111111111111";
const cat = "22222222-2222-4222-8222-222222222222";
const base = {
  type: "EXPENSE", id, description: "Hospedagem", categoryId: cat, amount: "120.50",
  competenceDate: "2026-12-01", dueDate: "2026-12-10",
};

beforeEach(() => rpc.mockReset().mockResolvedValue({ error: null }));

describe("correção de lançamentos (A1)", () => {
  it("edição exige motivo e vai pela RPC atômica", async () => {
    await expect(updateEntry(base)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
    await updateEntry({ ...base, reason: "valor da fatura" });
    expect(rpc).toHaveBeenCalledWith("update_financial_entry", expect.objectContaining({ p_id: id, p_reason: "valor da fatura" }));
    expect(rpc.mock.calls[0][1].p_changes.amount).toBe(120.5);
  });

  it("receita não envia centro de custo", async () => {
    await updateEntry({ ...base, type: "REVENUE", costCenterId: cat, reason: "ajuste" });
    expect(rpc.mock.calls[0][1].p_changes.cost_center_id).toBeNull();
  });

  it("correção de pagamento exige conta, data e motivo", async () => {
    await expect(correctPayment({ type: "REVENUE", paymentId: id, accountId: cat, paidAt: "2026-12-01" })).rejects.toThrow();
    await correctPayment({ type: "REVENUE", paymentId: id, accountId: cat, paidAt: "2026-12-01", reason: "conta errada" });
    expect(rpc).toHaveBeenCalledWith("correct_entry_payment", expect.objectContaining({ p_account_id: cat }));
  });

  it("estorno e exclusão exigem motivo", async () => {
    await expect(reversePayment({ type: "EXPENSE", paymentId: id, reason: "" })).rejects.toThrow();
    await expect(removeEntry({ type: "EXPENSE", id, mode: "DELETE", reason: "x" })).rejects.toThrow();
    await removeEntry({ type: "EXPENSE", id, mode: "DELETE", reason: "lançado em duplicidade" });
    expect(rpc).toHaveBeenCalledWith("remove_financial_entry", expect.objectContaining({ p_mode: "DELETE" }));
  });

  it("erros do banco viram mensagens claras", async () => {
    rpc.mockResolvedValue({ error: { message: "QARVON_GENERATED_LOCKED" } });
    await expect(updateEntry({ ...base, reason: "teste" })).rejects.toThrow(/contrato ou recorrência/);
    rpc.mockResolvedValue({ error: { message: "QARVON_HAS_PAYMENTS" } });
    await expect(removeEntry({ type: "EXPENSE", id, mode: "DELETE", reason: "teste" })).rejects.toThrow(/pagamentos/);
  });
});
