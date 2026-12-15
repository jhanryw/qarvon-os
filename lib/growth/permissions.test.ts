import { describe, expect, it } from "vitest";
import { can } from "@/lib/auth/permissions";
import { benchmarkInputSchema } from "@/lib/growth/benchmarks";

describe("permissões da Growth Calculator", () => {
  it("ADMIN e SALES usam; só ADMIN administra referências; PRODUCTION sem acesso", () => {
    expect([can("ADMIN", "growth"), can("SALES", "growth"), can("PRODUCTION", "growth")]).toEqual([true, true, false]);
    expect([can("ADMIN", "growth.benchmarks"), can("SALES", "growth.benchmarks"), can("PRODUCTION", "growth.benchmarks")]).toEqual([true, false, false]);
  });
  it("usar a calculadora não concede acesso ao financeiro", () => expect(can("SALES", "finance")).toBe(false));
});

const valid = { niche: "X", metric: "CLOSE_RATE" as const, value: 0.2, metric_definition: "d", source_kind: "MANUAL_ASSUMPTION" as const, source: "s", reference_date: "2026-12-01", confidence: "LOW" as const };
describe("validação de referências", () => {
  it("aceita referência com fonte", () => expect(benchmarkInputSchema.safeParse(valid).success).toBe(true));
  it.each([[{ value: 1.5 }], [{ value: -1 }], [{ source: "" }], [{ metric_definition: "" }], [{ metric: "CPL", value: 0 }], [{ reference_date: "ontem" }]])("rejeita %j", (o) =>
    expect(benchmarkInputSchema.safeParse({ ...valid, ...o }).success).toBe(false));
});
