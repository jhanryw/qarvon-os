import { describe, expect, it } from "vitest";
import { computeBudgetSummary } from "@/lib/meta-marketing/budget";
import {
  DEFAULT_ALERT_THRESHOLDS,
  dedupeAlerts,
  evaluateBudgetAlerts,
  evaluateCostPerResultAlert,
  evaluateLowBalanceAlert,
  evaluateSyncFailureAlert,
} from "@/lib/meta-marketing/alerts";

const PERIOD = { startsAt: "2026-12-01", endsAt: "2026-12-10", plannedAmount: 1000, extraAdjustments: 0 };

describe("evaluateBudgetAlerts", () => {
  it("nenhum alerta quando o consumo está dentro do ritmo e bem abaixo do limite", () => {
    // 5 dias decorridos de 10, consumo proporcional (500 de 1000 = ritmo ideal).
    const summary = computeBudgetSummary(PERIOD, 500, "2026-12-05");
    expect(evaluateBudgetAlerts(summary, "Cliente X")).toEqual([]);
  });

  it("PROJECTION_OVER_BUDGET quando a projeção de consumo passa da verba total", () => {
    // 2 dias decorridos, já gastou 500 -> projeção = 500/2*10 = 2500, > 1000.
    const summary = computeBudgetSummary(PERIOD, 500, "2026-12-02");
    const alerts = evaluateBudgetAlerts(summary, "Cliente X");
    expect(alerts.some((a) => a.type === "PROJECTION_OVER_BUDGET")).toBe(true);
  });

  it("PACE_TOO_FAST quando o consumo diário médio está muito acima do ideal", () => {
    // ideal = 1000/10 = 100/dia; consumo médio = 500/2 = 250/dia (150% acima).
    const summary = computeBudgetSummary(PERIOD, 500, "2026-12-02");
    const alerts = evaluateBudgetAlerts(summary, "Cliente X");
    expect(alerts.some((a) => a.type === "PACE_TOO_FAST")).toBe(true);
  });

  it("PACE_TOO_SLOW quando o consumo diário médio está muito abaixo do ideal", () => {
    // ideal = 100/dia; consumo médio = 50/5 = 10/dia (90% abaixo).
    const summary = computeBudgetSummary(PERIOD, 50, "2026-12-05");
    const alerts = evaluateBudgetAlerts(summary, "Cliente X");
    expect(alerts.some((a) => a.type === "PACE_TOO_SLOW")).toBe(true);
  });

  it("BUDGET_NEAR_EXHAUSTION quando percentConsumed (fração) cruza o limiar percentual", () => {
    const summary = computeBudgetSummary(PERIOD, 950, "2026-12-10");
    const alerts = evaluateBudgetAlerts(summary, "Cliente X");
    const alert = alerts.find((a) => a.type === "BUDGET_NEAR_EXHAUSTION");
    expect(alert).toBeDefined();
    expect(alert!.message).toContain("95%");
  });

  it("nunca gera alerta de verba quando a verba total é zero (summary com percentConsumed null)", () => {
    const summary = computeBudgetSummary({ ...PERIOD, plannedAmount: 0 }, 0, "2026-12-05");
    expect(evaluateBudgetAlerts(summary, "Cliente X")).toEqual([]);
  });
});

describe("evaluateCostPerResultAlert", () => {
  it("null quando o custo ou a meta estão ausentes (nunca aproxima)", () => {
    expect(evaluateCostPerResultAlert("Cliente X", "CPL", null, 50)).toBeNull();
    expect(evaluateCostPerResultAlert("Cliente X", "CPL", 60, null)).toBeNull();
  });

  it("null quando o custo está dentro da meta", () => {
    expect(evaluateCostPerResultAlert("Cliente X", "CPL", 40, 50)).toBeNull();
  });

  it("alerta quando o custo está acima da meta", () => {
    const alert = evaluateCostPerResultAlert("Cliente X", "CPL", 60, 50);
    expect(alert?.type).toBe("COST_PER_RESULT_OVER_GOAL");
  });
});

describe("evaluateLowBalanceAlert", () => {
  it("nunca alerta quando o saldo não está disponível (null != 0)", () => {
    expect(evaluateLowBalanceAlert("Cliente X", null, 100)).toBeNull();
  });

  it("alerta quando o saldo está no ou abaixo do limiar", () => {
    expect(evaluateLowBalanceAlert("Cliente X", 50, 100)?.type).toBe("LOW_BALANCE");
  });
});

describe("evaluateSyncFailureAlert", () => {
  it("só alerta em status FAILED", () => {
    expect(evaluateSyncFailureAlert("Cliente X", "SUCCESS", null)).toBeNull();
    expect(evaluateSyncFailureAlert("Cliente X", "RUNNING", null)).toBeNull();
    expect(evaluateSyncFailureAlert("Cliente X", "FAILED", "timeout")?.message).toContain("timeout");
  });
});

describe("dedupeAlerts", () => {
  it("colapsa alertas do mesmo tipo+contexto, mantendo o primeiro", () => {
    const alerts = [
      { type: "SYNC_FAILED" as const, severity: "CRITICAL" as const, message: "a", contextKey: "SYNC_FAILED" },
      { type: "SYNC_FAILED" as const, severity: "CRITICAL" as const, message: "b", contextKey: "SYNC_FAILED" },
    ];
    expect(dedupeAlerts(alerts)).toEqual([alerts[0]]);
  });

  it("mantém alertas de contextos diferentes", () => {
    const alerts = [
      { type: "COST_PER_RESULT_OVER_GOAL" as const, severity: "WARNING" as const, message: "a", contextKey: "COST_PER_RESULT_OVER_GOAL:CPL" },
      { type: "COST_PER_RESULT_OVER_GOAL" as const, severity: "WARNING" as const, message: "b", contextKey: "COST_PER_RESULT_OVER_GOAL:CPA" },
    ];
    expect(dedupeAlerts(alerts)).toHaveLength(2);
  });
});

it("DEFAULT_ALERT_THRESHOLDS está definido e usável sem configuração explícita", () => {
  expect(DEFAULT_ALERT_THRESHOLDS.budgetNearExhaustionPercent).toBe(90);
});
