// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { snapshotRows } = await import("./history");
import type { CockpitSnapshot } from "./types";

const base = { key: "mrr", label: "MRR", unit: "money" as const, definition: "d", period: "p", source: "s", updatedAt: null };
describe("snapshotRows", () => {
  it("indisponível grava nulo (nunca zero) e preserva fonte/definição", () => {
    const snap = { today: "2027-01-10", period: { from: "2027-01-01", to: "2027-01-31", label: "x" }, sections: [{ key: "a", title: "A", href: "/", indicators: [
      { ...base, value: 0, status: "OK" as const }, { ...base, key: "cash", label: "Caixa", value: 999, status: "UNAVAILABLE" as const },
    ] }] } as unknown as CockpitSnapshot;
    const rows = snapshotRows(snap, "org");
    expect(rows[0]).toMatchObject({ indicator_key: "mrr", value: 0, status: "OK", source: "s", organization_id: "org", snapshot_date: "2027-01-10", period_key: "2027-01-01_2027-01-31" });
    expect(rows[1].value).toBeNull();
  });
});
