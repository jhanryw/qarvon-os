import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: vi.fn(async () => ({ profile: { role: "ADMIN" } })) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

import { requireExecutive, requireExecutivePage } from "./access";
import { createGoalSchema } from "./goals";

describe("acesso executivo", () => {
  beforeEach(() => rpc.mockReset());
  it.each([
    { data: false, error: null },
    { data: null, error: { message: "sem função" } },
  ])("nega papel ADMIN sem concessão ou com erro na consulta", async (result) => {
    rpc.mockResolvedValue(result);
    await expect(requireExecutive()).rejects.toThrow("restrito");
    await expect(requireExecutivePage()).rejects.toThrow("redirect:");
  });
  it("libera quando o banco confirma", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await expect(requireExecutive()).resolves.toBeTruthy();
  });
  it("valida a meta", () => {
    const base = { metric: "MRR", target: "10", ownerProfileId: "00000000-0000-4000-8000-000000000000", startsOn: "2027-01-01", endsOn: "2027-01-31" };
    expect(createGoalSchema.safeParse(base).success).toBe(true);
    expect(createGoalSchema.safeParse({ ...base, endsOn: "2026-12-31" }).success).toBe(false);
    expect(createGoalSchema.safeParse({ ...base, target: "0" }).success).toBe(false);
  });
});
