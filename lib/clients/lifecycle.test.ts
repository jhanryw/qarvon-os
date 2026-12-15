import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc })) }));

import { deleteClientPermanently, getClientDeletionImpact, setClientLifecycle } from "@/lib/clients/lifecycle";

const id = "11111111-1111-4111-8111-111111111111";
beforeEach(() => rpc.mockReset().mockResolvedValue({ data: [], error: null }));

describe("ciclo de vida do cliente (A2)", () => {
  it("exige motivo e envia a data de encerramento", async () => {
    await expect(setClientLifecycle({ clientId: id, action: "CLOSE", reason: "" })).rejects.toThrow();
    await setClientLifecycle({ clientId: id, action: "CLOSE", reason: "cancelou", endedAt: "2026-12-01" });
    expect(rpc).toHaveBeenCalledWith("set_client_lifecycle", { p_client_id: id, p_action: "CLOSE", p_reason: "cancelou", p_date: "2026-12-01" });
  });
  it("não aceita ação desconhecida", async () => {
    await expect(setClientLifecycle({ clientId: id, action: "DROP", reason: "abc" })).rejects.toThrow();
  });
  it("lista o impacto antes de excluir", async () => {
    rpc.mockResolvedValue({ data: [{ reason: "receivables", row_count: 3, blocks: true }], error: null });
    expect(await getClientDeletionImpact(id)).toEqual([{ reason: "receivables", count: 3, blocks: true }]);
  });
  it("exclusão com dependências vira mensagem clara", async () => {
    rpc.mockResolvedValue({ error: { message: "QARVON_HAS_DEPENDENCIES" } });
    await expect(deleteClientPermanently({ clientId: id, reason: "indevido" })).rejects.toThrow(/preservados/);
  });
});
