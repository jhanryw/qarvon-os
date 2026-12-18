import { describe, expect, it } from "vitest";
import { buildBriefing, goalProgress, lastMonths, resolvePeriod, sortAttention, syncStates, variation } from "./logic";
import type { CockpitSnapshot, Goal, Indicator } from "./types";

const goal: Goal = { id: "g", metric: "RECEIVED_REVENUE", target: 1000, ownerName: "A", startsOn: "2026-12-01", endsOn: "2026-12-31" };
const ind = (over: Partial<Indicator>): Indicator => ({
  key: "k", label: "K", value: 110, previous: 100, unit: "money", status: "OK", definition: "", period: "", source: "", updatedAt: null, ...over,
});

describe("períodos", () => {
  it("mês atual compara com intervalo anterior do mesmo tamanho", () => {
    expect(resolvePeriod(undefined, "2026-03-10")).toMatchObject({
      from: "2026-03-01", to: "2026-03-10", previous: { from: "2026-02-19", to: "2026-02-28" },
    });
  });
  it("chave inválida cai no mês; meses atravessam o ano e param em hoje", () => {
    expect(resolvePeriod("xyz", "2026-01-05").key).toBe("mes");
    expect(lastMonths("2026-01-15", 2)).toEqual([
      { month: "2025-12", from: "2025-12-01", to: "2025-12-31" },
      { month: "2026-01", from: "2026-01-01", to: "2026-01-15" },
    ]);
  });
});

describe("metas", () => {
  it("projeta só com base suficiente", () => {
    const early = goalProgress(goal, { value: 100, status: "OK" }, "2026-12-05");
    expect(early).toMatchObject({ percent: 0.1, gap: 900, projection: null, state: "IN_PROGRESS" });
    expect(goalProgress(goal, { value: 500, status: "OK" }, "2026-12-20").projection).toBeCloseTo(775);
  });
  it("não projeta saldo nem dado parcial", () => {
    expect(goalProgress({ ...goal, metric: "CASH" }, { value: 500, status: "OK" }, "2026-12-20").projection).toBeNull();
    expect(goalProgress(goal, { value: 500, status: "PARTIAL" }, "2026-12-20").projection).toBeNull();
  });
  it("sem dado nunca vira zero; encerrada vira não atingida", () => {
    expect(goalProgress(goal, { value: null, status: "UNAVAILABLE" }, "2026-12-20")).toMatchObject({ percent: null, state: "UNKNOWN" });
    expect(goalProgress(goal, { value: 900, status: "OK" }, "2027-01-02").state).toBe("MISSED");
    expect(goalProgress(goal, { value: null, status: "OK" }, "2026-11-30").state).toBe("NOT_STARTED");
  });
});

describe("rotinas", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("distingue em dia, atrasada, com erro, ausente e consulta indisponível", () => {
    const rows = [
      { job_name: "meta-marketing-sync", last_started_at: "2026-12-13T05:00:00Z", last_status: "SUCCESS", last_success_at: "2026-12-13T05:00:00Z", last_error_code: null },
      { job_name: "financial-generation", last_started_at: "2026-12-13T05:00:00Z", last_status: "FAILED", last_success_at: null, last_error_code: "X" },
    ];
    expect(syncStates(rows, now).map((s) => s.status)).toEqual(["STALE", "PARTIAL", "UNAVAILABLE", "UNAVAILABLE"]);
    expect(syncStates(null, now).every((s) => s.status === "UNAVAILABLE")).toBe(true);
  });
});

describe("briefing e prioridade", () => {
  it("não compara indicador sem base confiável", () => {
    expect(variation(ind({}))).toBeCloseTo(0.1);
    expect(variation(ind({ status: "STALE" }))).toBeNull();
    expect(variation(ind({ previous: 0 }))).toBeNull();
    expect(variation(ind({ value: null }))).toBeNull();
  });
  it("é determinístico e declara fontes faltantes", () => {
    const snapshot = {
      sections: [{ key: "f", title: "F", href: "/", indicators: [ind({ label: "Despesas", higherIsBetter: false }), ind({ value: null, status: "UNAVAILABLE" })] }],
      attention: [], goals: null, syncs: [],
    } as unknown as CockpitSnapshot;
    const text = buildBriefing(snapshot).flatMap((b) => b.lines).join(" ");
    expect(text).toContain("desfavorável");
    expect(text).toContain("Metas indisponíveis");
    expect(text).toContain("1 indicador(es) indisponível(is)");
  });
  it("ordena críticos primeiro", () => {
    const item = (priority: "MEDIUM" | "CRITICAL") => ({ priority, origin: "", title: "", evidence: "", href: "" });
    expect(sortAttention([item("MEDIUM"), item("CRITICAL")])[0].priority).toBe("CRITICAL");
  });
});
