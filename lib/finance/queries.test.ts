// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { listPayables } = await import("@/lib/finance/queries");

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1" });
  createClient.mockReset();
});

// Antes da fase 2 da auditoria de performance, listPayables() não tinha
// filtro por cliente: a ficha do cliente buscava TODAS as contas a pagar
// da organização (sem limite) só para filtrar em JavaScript a 1 cliente.
// Este teste trava que o filtro vai para o banco (.eq("client_id", ...))
// em vez de voltar a depender de filtro client-side.
describe("listPayables com clientId", () => {
  it("filtra por client_id no banco, não traz as de outros clientes", async () => {
    const eqCalls: Array<[string, unknown]> = [];
    const payablesChain = {
      select: () => payablesChain,
      eq: (column: string, value: unknown) => {
        eqCalls.push([column, value]);
        return payablesChain;
      },
      order: () => Promise.resolve({ data: [], error: null }),
    };
    const client = {
      from: (table: string) => {
        if (table === "payables") return payablesChain;
        throw new Error(`tabela inesperada: ${table}`);
      },
    };
    createClient.mockResolvedValue(client);

    const result = await listPayables({ clientId: "client-1" });

    expect(result).toEqual([]);
    expect(eqCalls).toContainEqual(["client_id", "client-1"]);
    expect(eqCalls).toContainEqual(["organization_id", "org-1"]);
  });

  it("sem clientId, não filtra por cliente (continua listando a organização toda)", async () => {
    const eqCalls: Array<[string, unknown]> = [];
    const payablesChain = {
      select: () => payablesChain,
      eq: (column: string, value: unknown) => {
        eqCalls.push([column, value]);
        return payablesChain;
      },
      order: () => Promise.resolve({ data: [], error: null }),
    };
    const client = {
      from: (table: string) => {
        if (table === "payables") return payablesChain;
        throw new Error(`tabela inesperada: ${table}`);
      },
    };
    createClient.mockResolvedValue(client);

    await listPayables();

    expect(eqCalls.some(([column]) => column === "client_id")).toBe(false);
  });
});
