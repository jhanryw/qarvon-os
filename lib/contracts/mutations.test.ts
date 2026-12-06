// @vitest-environment node
//
// node (não jsdom): mutations.ts importa "server-only" via
// lib/supabase/server.ts — mesmo motivo de lib/finance/mutations.test.ts.
// Cobre especificamente deleteContract (migration 20261209140000):
// exclusão definitiva só permitida para contratos em DRAFT.
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { deleteContract } = await import("@/lib/contracts/mutations");

const CONTRACT_ID = "66666666-6666-4666-8666-666666666666";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
});

describe("deleteContract", () => {
  it("exclui o contrato DRAFT isolado pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const select = vi.fn().mockResolvedValue({ data: [{ id: CONTRACT_ID }], error: null });
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteContract(CONTRACT_ID);

    expect(from).toHaveBeenCalledWith("contracts");
    expect(eqId).toHaveBeenCalledWith("id", CONTRACT_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });

  it("lança VALIDATION_ERROR quando o contrato não está em DRAFT (RLS filtra, 0 linhas afetadas)", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await expect(deleteContract(CONTRACT_ID)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
