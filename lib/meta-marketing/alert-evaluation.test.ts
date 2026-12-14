import { describe, expect, it, vi } from "vitest";
import type { AccountSyncState } from "@/lib/meta-marketing/alert-evaluation";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
const { evaluateClientAlerts } = await import("@/lib/meta-marketing/alert-evaluation");

const now = new Date("2026-03-15T12:00:00Z");
const ok: AccountSyncState = { lastSyncedAt: "2026-03-15T11:00:00Z", lastFinished: { status: "SUCCESS", error: null } };
const failed: AccountSyncState = { ...ok, lastFinished: { status: "FAILED", error: "token" } };
const budget = { accountIds: ["a"], startsAt: "2026-03-01", endsAt: "2026-03-31", plannedAmount: 100, extraAdjustments: 0, consumed: 95 };
const run = (accounts: Array<[string, AccountSyncState]>, budgets = [budget]) =>
  evaluateClientAlerts({ clientName: "C", accounts: new Map(accounts), budgets, today: "2026-03-15", now });

describe("B12 — alertas com dados válidos", () => {
  it("coleta válida e recente gera alerta de verba e permite resolver", () => {
    const { alerts, resolveTypes } = run([["a", ok]]);
    expect(alerts.map((a) => a.type)).toContain("BUDGET_NEAR_EXHAUSTION");
    expect(resolveTypes).toEqual(expect.arrayContaining(["SYNC_FAILED", "BUDGET_NEAR_EXHAUSTION"]));
  });

  it.each([
    ["dados antigos", { ...ok, lastSyncedAt: "2026-03-10T00:00:00Z" }],
    ["nunca sincronizada", { lastSyncedAt: null, lastFinished: null }],
    ["falha", failed],
  ])("não cria nem resolve alerta de verba: %s", (_label, state) => {
    const { alerts, resolveTypes } = run([["a", state as AccountSyncState]]);
    expect(alerts.some((a) => a.type === "BUDGET_NEAR_EXHAUSTION")).toBe(false);
    expect(resolveTypes).not.toContain("BUDGET_NEAR_EXHAUSTION");
  });

  it("falhas de duas contas viram um único alerta, sem resolver", () => {
    const { alerts, resolveTypes } = run([["a", failed], ["b", failed]], []);
    expect(alerts.filter((a) => a.type === "SYNC_FAILED")).toHaveLength(1);
    expect(resolveTypes).not.toContain("SYNC_FAILED");
  });

  it("uma conta incompleta no período bloqueia o cálculo inteiro", () => {
    const { resolveTypes } = run([["a", ok], ["b", { lastSyncedAt: null, lastFinished: null }]], [{ ...budget, accountIds: ["a", "b"] }]);
    expect(resolveTypes).toEqual([]);
  });
});
