// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { getAgendaRangeData } = await import("@/lib/scheduling/queries");

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1" });
  createClient.mockReset();
});

// Antes da fase 2 da auditoria de performance, getAgendaRangeData buscava
// TODAS as production_tasks da organização (sem filtro de data) e
// filtrava em JavaScript — no cenário de referência (1.000 tarefas), toda
// visualização de agenda baixava as 1.000 linhas. Este teste trava que o
// filtro de período (capture_date OU production_deadline) vai no .or() da
// consulta a production_tasks, não só no filtro em memória.
describe("getAgendaRangeData", () => {
  it("filtra production_tasks por período no banco (.or), não só em JS", async () => {
    let productionTasksOrFilter: string | undefined;
    const appointmentsChain = {
      select: () => appointmentsChain,
      eq: () => appointmentsChain,
      gte: () => appointmentsChain,
      lte: () => appointmentsChain,
      order: () => Promise.resolve({ data: [], error: null }),
    };
    const productionTasksChain = {
      select: () => productionTasksChain,
      eq: () => productionTasksChain,
      or: (filter: string) => {
        productionTasksOrFilter = filter;
        return productionTasksChain;
      },
      order: () =>
        Promise.resolve({
          data: [
            {
              id: "t1",
              title: "Gravação",
              client_id: "c1",
              responsible_profile_id: null,
              capture_date: "2026-01-15",
              production_deadline: null,
            },
          ],
          error: null,
        }),
    };
    createClient.mockResolvedValue({
      from: (table: string) => (table === "production_tasks" ? productionTasksChain : table === "production_task_recordings" ? { select: () => ({ in: async () => ({ data: [], error: null }) }) } : appointmentsChain),
    });

    const result = await getAgendaRangeData("2026-01-01", "2026-01-31");

    expect(productionTasksOrFilter).toBe(
      "and(capture_date.gte.2026-01-01,capture_date.lte.2026-01-31)," +
        "and(production_deadline.gte.2026-01-01,production_deadline.lte.2026-01-31)",
    );
    expect(result.productionOverlay).toEqual([
      { id: "t1", title: "Gravação", client_id: "c1", responsible_profile_id: null, kind: "CAPTURE", date: "2026-01-15" },
    ]);
  });
});
