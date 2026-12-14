import { describe, expect, it } from "vitest";
import { buildChecklist, type ChecklistFacts } from "@/lib/finance/checklist";
import { defaultPreset, periodFromPreset } from "@/lib/utils/periods";

const facts: ChecklistFacts = {
  accounts: 2, accountsWithOpening: 1, activeContracts: 1, contractsWithoutEnd: 0, recurringRevenue: 0,
  recurringExpense: 0, oldReceivables: 0, oldPayables: 0, categories: 3, ltvClients: 1, ltvCovered: 1, jobs: null,
};

describe("virada 2027", () => {
  it("mede o que dá para medir e exige confirmação no resto", () => {
    const done = Object.fromEntries(buildChecklist(facts, ["CONTRACTS"]).map((i) => [i.key, i.done]));
    expect(done).toMatchObject({ OPENING: false, CONTRACTS: true, CATEGORIES: false, LTV: true, JOBS: false });
  });
  it("período padrão muda só na virada e não fecha os anteriores", () => {
    expect(defaultPreset("2026-12-31")).toBe("30");
    expect(defaultPreset("2027-01-01")).toBe("2027");
    expect(periodFromPreset("2027", "2027-03-10")).toEqual({ from: "2027-01-01", to: "2027-03-10" });
  });
});
