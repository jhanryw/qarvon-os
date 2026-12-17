// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { amendmentSchema } = await import("./amendments");

const base = { contractId: "7b1d5a4e-1c36-4a47-9b57-2f0c1a7b9d11", effectiveOn: "2027-03-01", description: "reajuste" };
const svc = "1b1d5a4e-1c36-4a47-9b57-2f0c1a7b9d12";
describe("amendmentSchema", () => {
  it("exige serviço e valor no reajuste", () => {
    expect(amendmentSchema.safeParse({ ...base, kind: "AMOUNT_CHANGE" }).success).toBe(false);
    expect(amendmentSchema.safeParse({ ...base, kind: "AMOUNT_CHANGE", clientServiceId: svc, newAmount: 3000 }).success).toBe(true);
  });
  it("exige nova data na prorrogação e descrição sempre", () => {
    expect(amendmentSchema.safeParse({ ...base, kind: "TERM_EXTENSION" }).success).toBe(false);
    expect(amendmentSchema.safeParse({ ...base, kind: "TERM_EXTENSION", newEndsAt: "2027-12-31" }).success).toBe(true);
    expect(amendmentSchema.safeParse({ ...base, description: " ", kind: "TERM_EXTENSION", newEndsAt: "2027-12-31" }).success).toBe(false);
  });
  it("rejeita valor negativo", () => {
    expect(amendmentSchema.safeParse({ ...base, kind: "AMOUNT_CHANGE", clientServiceId: svc, newAmount: -1 }).success).toBe(false);
  });
});
