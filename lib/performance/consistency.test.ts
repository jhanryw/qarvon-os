import { describe, expect, it } from "vitest";
import { marketBenchmark } from "@/lib/performance/engine";
import { forNiche, pickFor } from "@/lib/growth/select";
import type { Benchmark } from "@/lib/growth/benchmarks";

// Market Intelligence → Calculadora e Performance precisam escolher a mesma referência. Dados fictícios.
const ref = (id: string, extra: Record<string, unknown> = {}) => ({
  id, niche: "Moda íntima", metric: "COST_PER_CONVERSATION", value: 9, platform: "Meta", conversion_type: "CONVERSATION", currency: "BRL",
  origin_class: "EXTERNAL_MARKET", confidence: "LOW", sample_size: null, reference_date: "2026-12-01", reviewed_at: null, is_demo: false, is_preferred: false, is_approximation: false, archived_at: null, source: "Ficticia", ...extra,
}) as unknown as Benchmark;

describe("consistência entre calculadora e performance", () => {
  const all = [ref("antiga", { reference_date: "2026-01-01" }), ref("alta", { confidence: "HIGH", value: 7 }), ref("usd", { currency: "USD", confidence: "HIGH" }), ref("b2b", { origin_class: "B2B_PROSPECTING" as never }), ref("arquivada", { archived_at: "2026-12-01", is_preferred: true })];
  it("mesma referência nos dois lados", () => {
    const calculator = pickFor(forNiche(all, ["Moda íntima"]), "Meta", "CONVERSATION").cost;
    const monitor = marketBenchmark(all, { benchmarkId: null, nicheName: "moda intima", resultKind: "CONVERSATIONS" }, "BRL", new Date("2026-12-16"));
    expect(calculator?.id).toBe("alta");
    expect(monitor).toMatchObject({ id: "alta", value: 7 });
  });
});
