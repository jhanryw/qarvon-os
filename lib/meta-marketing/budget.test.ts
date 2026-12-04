import { describe, expect, it } from "vitest";
import {
  computeDerivedMetrics,
  sumAggregatedMetrics,
  computeBudgetSummary,
} from "@/lib/meta-marketing/budget";
import type { AggregatedMetrics } from "@/lib/meta-marketing/types";

function metrics(overrides: Partial<AggregatedMetrics> = {}): AggregatedMetrics {
  return {
    spend: 1000,
    impressions: 100_000,
    clicks: 2000,
    leads: 50,
    conversationsStarted: null,
    purchases: 10,
    conversionValue: 3000,
    addToCart: null,
    ...overrides,
  };
}

describe("computeDerivedMetrics", () => {
  it("calcula CPM, CPC, CTR, CPL, CPA e ROAS a partir do numerador/denominador corretos", () => {
    const result = computeDerivedMetrics(metrics());

    expect(result.cpm).toBeCloseTo((1000 * 1000) / 100_000);
    expect(result.cpc).toBeCloseTo(1000 / 2000);
    expect(result.ctr).toBeCloseTo(2000 / 100_000);
    expect(result.cpl).toBeCloseTo(1000 / 50);
    expect(result.cpa).toBeCloseTo(1000 / 10);
    expect(result.roas).toBeCloseTo(3000 / 1000);
  });

  it("retorna null (não zero) quando o denominador é ausente", () => {
    const result = computeDerivedMetrics(metrics({ leads: null }));
    expect(result.cpl).toBeNull();
  });

  it("retorna null (não zero/Infinity) quando o denominador é zero", () => {
    const result = computeDerivedMetrics(metrics({ clicks: 0 }));
    expect(result.cpc).toBeNull();
  });

  it("retorna null quando o numerador é ausente", () => {
    const result = computeDerivedMetrics(metrics({ conversionValue: null }));
    expect(result.roas).toBeNull();
  });
});

describe("sumAggregatedMetrics", () => {
  it("soma spend (sempre aditivo) normalmente", () => {
    const result = sumAggregatedMetrics([metrics({ spend: 100 }), metrics({ spend: 200 })]);
    expect(result.spend).toBe(300);
  });

  it("mantém null quando NENHUMA linha tem a métrica disponível", () => {
    const result = sumAggregatedMetrics([
      metrics({ addToCart: null }),
      metrics({ addToCart: null }),
    ]);
    expect(result.addToCart).toBeNull();
  });

  it("soma os valores conhecidos quando ao menos uma linha tem a métrica", () => {
    const result = sumAggregatedMetrics([
      metrics({ leads: 10 }),
      metrics({ leads: null }),
      metrics({ leads: 5 }),
    ]);
    expect(result.leads).toBe(15);
  });
});

describe("computeBudgetSummary", () => {
  const period = {
    startsAt: "2026-01-01",
    endsAt: "2026-01-31",
    plannedAmount: 3100,
    extraAdjustments: 0,
  };

  it("calcula verba total, consumida, restante e % consumido", () => {
    const summary = computeBudgetSummary(period, 1550, "2026-01-16");

    expect(summary.totalBudget).toBe(3100);
    expect(summary.remainingBudget).toBe(1550);
    expect(summary.percentConsumed).toBeCloseTo(0.5);
    expect(summary.daysTotal).toBe(31);
  });

  it("retorna percentConsumed null quando a verba total é zero (não divide por zero)", () => {
    const summary = computeBudgetSummary(
      { ...period, plannedAmount: 0, extraAdjustments: 0 },
      0,
      "2026-01-16",
    );
    expect(summary.percentConsumed).toBeNull();
  });

  it("inclui ajustes extras na verba total", () => {
    const summary = computeBudgetSummary(
      { ...period, extraAdjustments: 500 },
      0,
      "2026-01-01",
    );
    expect(summary.totalBudget).toBe(3600);
  });

  it("calcula média diária e projeção a partir dos dias decorridos", () => {
    // 2026-01-01 a 2026-01-10 = 10 dias decorridos, 310 consumido.
    const summary = computeBudgetSummary(period, 310, "2026-01-10");

    expect(summary.daysElapsed).toBe(10);
    expect(summary.dailyAverageSpend).toBeCloseTo(31);
    expect(summary.projectedTotalSpend).toBeCloseTo(31 * 31);
  });

  it("retorna dailyAverageSpend null antes do início do período (0 dias decorridos)", () => {
    const summary = computeBudgetSummary(period, 0, "2025-12-20");
    expect(summary.daysElapsed).toBe(0);
    expect(summary.dailyAverageSpend).toBeNull();
  });

  it("retorna dailyRemainingBudget null quando o período já terminou", () => {
    const summary = computeBudgetSummary(period, 3100, "2026-02-15");
    expect(summary.daysRemaining).toBe(0);
    expect(summary.dailyRemainingBudget).toBeNull();
  });
});
