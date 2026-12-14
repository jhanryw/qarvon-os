import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

const { can, homeFor } = await import("@/lib/auth/permissions");
const { requirePageAccess, requirePermission } = await import("@/lib/auth/require-permission");

const as = (role: string) => getTenantContext.mockResolvedValue({ profile: { role }, organizationId: "org" });

describe("matriz de permissões (B13)", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["finance", "dashboard", "contracts.manage"] as const)("%s é só de ADMIN", (permission) => {
    expect(can("ADMIN", permission)).toBe(true);
    expect(can("SALES", permission)).toBe(false);
    expect(can("PRODUCTION", permission)).toBe(false);
  });

  it("SALES mantém o comercial e só o resumo de contratos; PRODUCTION não", () => {
    for (const permission of ["crm", "contracts.summary"] as const) {
      expect(can("SALES", permission)).toBe(true);
      expect(can("PRODUCTION", permission)).toBe(false);
    }
  });

  it("requirePermission lança FORBIDDEN e a página redireciona para a área do papel", async () => {
    as("SALES");
    await expect(requirePermission("finance")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requirePageAccess("finance")).rejects.toThrow(`redirect:${homeFor("SALES")}`);
    as("ADMIN");
    await expect(requirePermission("finance")).resolves.toMatchObject({ organizationId: "org" });
  });

  it("server actions financeiras recusam SALES", async () => {
    as("SALES");
    vi.doMock("server-only", () => ({}));
    const actions = await import("@/lib/finance/actions");
    await expect(actions.listReceivablesAction({})).resolves.toMatchObject({ status: "error" });
  });
});
