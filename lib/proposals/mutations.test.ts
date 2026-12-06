// @vitest-environment node
//
// node (não jsdom): mutations.ts importa "server-only" via
// lib/supabase/server.ts — mesmo motivo de lib/finance/mutations.test.ts.
// Cobre especificamente deleteProposal (migration 20261209140000):
// exclusão definitiva só permitida para propostas em DRAFT.
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { deleteProposal } = await import("@/lib/proposals/mutations");

const PROPOSAL_ID = "77777777-7777-4777-8777-777777777777";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
});

describe("deleteProposal", () => {
  it("exclui a proposta DRAFT isolada pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const select = vi.fn().mockResolvedValue({ data: [{ id: PROPOSAL_ID }], error: null });
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteProposal(PROPOSAL_ID);

    expect(from).toHaveBeenCalledWith("proposals");
    expect(eqId).toHaveBeenCalledWith("id", PROPOSAL_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });

  it("lança VALIDATION_ERROR quando a proposta não está em DRAFT (RLS filtra, 0 linhas afetadas)", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqOrg = vi.fn(() => ({ select }));
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await expect(deleteProposal(PROPOSAL_ID)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
