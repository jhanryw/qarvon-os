// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { getCrmDashboardData } = await import("@/lib/crm-dashboard/queries");

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1", organization: { timezone: "America/Fortaleza" } });
  createClient.mockReset();
});

function fakeDashboardClient(tableRows: Record<string, unknown[]>) {
  const callsByTable = new Map<string, number>();
  function chainFor(table: string) {
    const rows = tableRows[table] ?? [];
    const result = { data: rows, error: null, count: rows.length };
    const chain = {
      eq: () => chain,
      gte: () => chain,
      lte: () => chain,
      in: () => chain,
      then: (resolve: (value: unknown) => void) => resolve(result),
    };
    return chain;
  }
  return {
    from: (table: string) => {
      callsByTable.set(table, (callsByTable.get(table) ?? 0) + 1);
      return { select: () => chainFor(table) };
    },
    callsByTable,
  };
}

// Antes da fase 2 da auditoria de performance, leadsReceived (contagem),
// leadsBySource e a coorte de conversão vinham de 3 SELECTs independentes
// em "leads" com o MESMO filtro (organization_id + created_at no período).
// Este teste trava que passam a ser 1 única consulta.
describe("getCrmDashboardData", () => {
  it("consulta a tabela leads exatamente uma vez para o período, não três", async () => {
    const client = fakeDashboardClient({
      leads: [
        { id: "l1", lead_source_id: "s1", lead_sources: { name: "Instagram" } },
        { id: "l2", lead_source_id: "s1", lead_sources: { name: "Instagram" } },
      ],
      proposals: [],
      deals: [{ mrr: 100, tcv: 0 }],
      lead_stage_history: [],
      pipeline_stages: [],
      client_services: [],
    });
    createClient.mockResolvedValue(client);

    const result = await getCrmDashboardData({ from: "2026-01-01", to: "2026-01-31" });

    expect(client.callsByTable.get("leads")).toBe(1);
    expect(result.leadsReceived).toBe(2);
    expect(result.leadsBySource).toEqual([{ sourceId: "s1", sourceName: "Instagram", count: 2 }]);
  });
});
