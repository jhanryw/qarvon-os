import { describe, expect, it } from "vitest";
import { alertsFor, DEFAULT_SETTINGS, evaluate, marketBenchmark } from "@/lib/performance/engine";
import { availableEntries, best, forNiche, pickFor } from "@/lib/growth/select";
import type { Benchmark } from "@/lib/growth/benchmarks";

const NOW = new Date("2026-12-16T15:00:00Z");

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

describe("carga inicial (premissas)", () => {
  const seed = ref("seed", { value: 8, source_kind: "MANUAL_ASSUMPTION", is_approximation: true, import_key: "seed|v1|x", version: 1, reference_date: "2026-12-16", conversion_type: "CONVERSATION" });
  const mine = ref("minha", { value: 5, source_kind: "MANUAL_ASSUMPTION", is_approximation: true, reference_date: "2026-01-01" });

  it("perde para referência cadastrada por alguém; editada passa a contar como própria", () => {
    expect(best([seed, mine], "COST_PER_CONVERSATION", "Meta")?.id).toBe("minha");
    expect(best([{ ...seed, version: 2 }, mine], "COST_PER_CONVERSATION", "Meta")?.id).toBe("seed");
  });
  it("dado fictício nunca passa na frente", () => {
    expect(best([ref("demo", { is_demo: true, is_preferred: true }), seed], "COST_PER_CONVERSATION", "Meta")?.id).toBe("seed");
  });
  it("canal escolhido não é trocado por outro", () => {
    expect(availableEntries([seed], "Meta")).toEqual(["CONVERSATION"]);
    expect(pickFor([seed], "Meta", "LEAD").entry).toBe("CONVERSATION");
    expect(pickFor([seed], "Meta", "LEAD", true).cost).toBeNull();
  });
});

describe("hipótese no monitor", () => {
  it("não classifica como crítico nem gera alerta; meta confirmada continua gerando", () => {
    const hypothesis = ref("h", { value: 5, source_kind: "MANUAL_ASSUMPTION", is_approximation: true, conversion_type: "CONVERSATION" });
    const run = (goalCost: number | null) => evaluate({
      clients: [{ id: "c", name: "Cliente" }],
      accounts: [{ id: "a", clientId: "c", name: "Conta", currency: "BRL", timezone: "America/Sao_Paulo", lastSyncedAt: NOW.toISOString(), lastSyncStatus: "SUCCESS" }],
      campaigns: [{ id: "k", accountId: "a", name: "K", status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT" }],
      adSets: [{ id: "s", campaignId: "k", accountId: "a", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP", promotedEvent: null }],
      adSetDays: [{ entityId: "s", date: "2026-12-15", spend: 400, conversations: 20, leads: null, purchases: null, revenue: null }],
      accountDays: [], links: [], benchmarks: [hypothesis],
      profiles: [{ id: "p", clientId: "c", adAccountId: null, label: "M", resultKind: "CONVERSATIONS", nicheName: "Moda íntima", region: null, businessModel: null, benchmarkId: null, goalCost, goalRoas: null, goalSource: null, tolerancePct: null, criticalPct: null, minResults: null, active: true }],
    }, DEFAULT_SETTINGS, NOW).groups[0];

    const provisional = run(null); // custo 20 contra hipótese 5: +300%
    expect(provisional).toMatchObject({ classification: "BELOW", benchmark: { hypothesis: true } });
    expect(provisional.reason).toContain("meta provisória");
    expect(alertsFor([provisional])).toEqual([]);
    expect(alertsFor([run(5)])[0]?.type).toBe("PERFORMANCE_CRITICAL");
  });
});
