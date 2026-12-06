// @vitest-environment node
//
// node (não jsdom): mutations.ts importa "server-only" via
// lib/supabase/server.ts — mesmo motivo de lib/finance/mutations.test.ts.
// Cobre especificamente deleteProductionTask/deleteProductionTaskComment
// (migration 20261209140000): exclusão definitiva de uma tarefa sem
// comentário/histórico ainda, diferente do arquivamento já existente
// (archiveProductionTask), que preserva histórico.
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { deleteProductionTask, deleteProductionTaskComment } = await import(
  "@/lib/production/mutations"
);

const TASK_ID = "88888888-8888-4888-8888-888888888888";
const COMMENT_ID = "99999999-9999-4999-8999-999999999999";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
});

describe("deleteProductionTask", () => {
  it("exclui a tarefa isolada pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: null });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteProductionTask(TASK_ID);

    expect(from).toHaveBeenCalledWith("production_tasks");
    expect(eqId).toHaveBeenCalledWith("id", TASK_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });

  it("mapeia violação de FK (23503) para HAS_DEPENDENCIES, orientando a arquivar", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: { code: "23503", message: "fk violation" } });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await expect(deleteProductionTask(TASK_ID)).rejects.toMatchObject({ code: "HAS_DEPENDENCIES" });
  });
});

describe("deleteProductionTaskComment", () => {
  it("exclui o comentário isolado pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: null });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteProductionTaskComment(COMMENT_ID);

    expect(from).toHaveBeenCalledWith("production_task_comments");
    expect(eqId).toHaveBeenCalledWith("id", COMMENT_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });
});
