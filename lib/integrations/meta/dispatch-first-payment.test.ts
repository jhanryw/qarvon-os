// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/integrations/meta/capi", () => ({ sendMetaPurchaseEvent: vi.fn() }));
const { dispatchWonConversion } = await import("@/lib/integrations/meta/dispatch");

let tablesRead: string[];
function mockDb(mode: string) {
  tablesRead = [];
  createAdminClient.mockReturnValue({
    from: (table: string) => {
      tablesRead.push(table);
      const chain: Record<string, unknown> = {};
      Object.assign(chain, {
        select: () => chain, eq: () => chain, update: () => chain,
        maybeSingle: async () => ({ data: table === "meta_integrations" ? { pixel_id: "123", conversion_value_mode: mode, active: true } : null }),
      });
      return chain;
    },
  });
}

beforeEach(() => { process.env.META_TOKEN_ENCRYPTION_KEY = "k"; });

describe("Purchase no primeiro pagamento (FIRST_PAYMENT)", () => {
  it("fechamento do negócio NÃO dispara Purchase nesse modo", async () => {
    mockDb("FIRST_PAYMENT");
    await dispatchWonConversion({ organizationId: "o", dealId: "d" });
    expect(tablesRead).toEqual(["meta_integrations"]);
  });
  it("recebimento NÃO dispara em modo TCV (evita Purchase duplicado)", async () => {
    mockDb("TCV");
    await dispatchWonConversion({ organizationId: "o", dealId: "d", firstPayment: { amount: 2000, paidAt: "2027-01-10T12:00:00Z" } });
    expect(tablesRead).toEqual(["meta_integrations"]);
  });
  it("recebimento em FIRST_PAYMENT avança para buscar o evento do negócio", async () => {
    mockDb("FIRST_PAYMENT");
    await dispatchWonConversion({ organizationId: "o", dealId: "d", firstPayment: { amount: 2000, paidAt: "2027-01-10T12:00:00Z" } });
    expect(tablesRead).toEqual(["meta_integrations", "conversion_events"]);
  });
});
