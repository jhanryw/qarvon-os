// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));
const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/production/queries", () => ({
  listProductionStages: vi.fn().mockResolvedValue([{ id: "s1", name: "Ideia" }]),
}));

const { listScriptItemsByIds, listScriptItems } = await import("@/lib/production/scripts-queries");

function chain(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "in", "gte", "lte"]) {
    q[m] = (...args: unknown[]) => {
      calls.push([m, args]);
      return m === "in" || m === "lte" ? Promise.resolve(result) : q;
    };
  }
  return { q, calls };
}

beforeEach(() => getTenantContext.mockResolvedValue({ organizationId: "org-1" }));

describe("isolamento da exportação de roteiros", () => {
  it("ids selecionados sempre restritos à organização e ao cliente da rota, sem arquivados", async () => {
    const { q, calls } = chain({ data: [], error: null });
    createClient.mockResolvedValue({ from: () => q });
    await listScriptItemsByIds("client-A", ["id-de-outro-cliente"]);
    expect(calls).toContainEqual(["eq", ["organization_id", "org-1"]]);
    expect(calls).toContainEqual(["eq", ["client_id", "client-A"]]);
    expect(calls).toContainEqual(["is", ["archived_at", null]]);
    expect(calls).toContainEqual(["in", ["id", ["id-de-outro-cliente"]]]);
  });

  it("listagem por período usa publish_date inclusivo e o mesmo isolamento", async () => {
    const { q, calls } = chain({ data: [], error: null });
    createClient.mockResolvedValue({ from: () => q });
    await listScriptItems("client-A", { from: "2026-12-01", to: "2026-12-31" });
    expect(calls).toContainEqual(["gte", ["publish_date", "2026-12-01"]]);
    expect(calls).toContainEqual(["lte", ["publish_date", "2026-12-31"]]);
    expect(calls).toContainEqual(["eq", ["client_id", "client-A"]]);
    expect(calls).toContainEqual(["eq", ["organization_id", "org-1"]]);
  });
});
