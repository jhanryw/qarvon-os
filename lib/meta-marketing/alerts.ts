import type { BudgetSummary } from "@/lib/meta-marketing/budget";
import type { Metric } from "@/lib/meta-marketing/types";

// Avaliação de alertas (docs/specs/03-meta-marketing.md §8) — funções
// puras: recebem o estado já calculado (BudgetSummary, métricas) e
// devolvem a lista de alertas correntes. Nenhuma delas lê o banco ou
// decide dedup entre execuções — isso exigiria uma tabela de histórico de
// alertas já disparados, não construída nesta sessão (ver
// docs/PROGRESS.md "Pendências" — registrado como pendência real, não
// aproximado). `dedupeAlerts` só colapsa duplicatas DENTRO de uma mesma
// chamada (ex.: o mesmo tipo de alerta vindo de duas contas do mesmo
// cliente).
export type AlertType =
  | "PROJECTION_OVER_BUDGET"
  | "PACE_TOO_FAST"
  | "PACE_TOO_SLOW"
  | "BUDGET_NEAR_EXHAUSTION"
  | "SYNC_FAILED"
  | "COST_PER_RESULT_OVER_GOAL"
  | "LOW_BALANCE"
  | "PERFORMANCE_CRITICAL" // lib/performance
  | "SPEND_WITHOUT_RESULT";

export type AlertSeverity = "INFO" | "WARNING" | "CRITICAL";

export interface Alert {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  contextKey: string;
}

export interface AlertThresholds {
  /** % da verba planejada acima da qual a projeção de consumo é um alerta (ex.: 100 = projeção estourando a verba). */
  projectionOverBudgetPercent: number;
  /** Tolerância de ritmo diário em relação ao ideal (ex.: 20 = alerta se consumo diário está >20% acima/abaixo do ideal). */
  paceTolerancePercent: number;
  /** % da verba consumida a partir do qual alertar "perto de esgotar". */
  budgetNearExhaustionPercent: number;
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  projectionOverBudgetPercent: 100,
  paceTolerancePercent: 20,
  budgetNearExhaustionPercent: 90,
};

export function evaluateBudgetAlerts(
  summary: BudgetSummary,
  clientLabel: string,
  thresholds: AlertThresholds = DEFAULT_ALERT_THRESHOLDS,
): Alert[] {
  const alerts: Alert[] = [];
  const totalBudget = summary.totalBudget;
  if (totalBudget <= 0) return alerts;

  if (summary.projectedTotalSpend !== null) {
    const projectedPercent = (summary.projectedTotalSpend / totalBudget) * 100;
    if (projectedPercent > thresholds.projectionOverBudgetPercent) {
      alerts.push({
        type: "PROJECTION_OVER_BUDGET",
        severity: "CRITICAL",
        message: `${clientLabel}: projeção de consumo (${projectedPercent.toFixed(0)}% da verba) estoura o planejado.`,
        contextKey: "PROJECTION_OVER_BUDGET",
      });
    }
  }

  // Ritmo ideal: verba total dividida igualmente pelos dias do período —
  // mesma premissa simples usada por dailyRemainingBudget em budget.ts
  // (não pondera sazonalidade, decisão de implementação).
  const idealDailyPace = summary.daysTotal > 0 ? totalBudget / summary.daysTotal : null;
  if (idealDailyPace !== null && summary.dailyAverageSpend !== null && idealDailyPace > 0) {
    const deviationPercent = ((summary.dailyAverageSpend - idealDailyPace) / idealDailyPace) * 100;
    if (deviationPercent >= thresholds.paceTolerancePercent) {
      alerts.push({
        type: "PACE_TOO_FAST",
        severity: "WARNING",
        message: `${clientLabel}: ritmo de consumo ${deviationPercent.toFixed(0)}% acima do ideal para o período.`,
        contextKey: "PACE_TOO_FAST",
      });
    } else if (deviationPercent <= -thresholds.paceTolerancePercent) {
      alerts.push({
        type: "PACE_TOO_SLOW",
        severity: "INFO",
        message: `${clientLabel}: ritmo de consumo ${Math.abs(deviationPercent).toFixed(0)}% abaixo do ideal para o período.`,
        contextKey: "PACE_TOO_SLOW",
      });
    }
  }

  // summary.percentConsumed é uma fração (0.9 = 90%, lib/meta-marketing/
  // budget.ts) — os limiares de alerta são em percentual (0-100), por
  // isso a conversão abaixo antes de comparar/exibir.
  const percentConsumedDisplay = summary.percentConsumed !== null ? summary.percentConsumed * 100 : null;
  if (percentConsumedDisplay !== null && percentConsumedDisplay >= thresholds.budgetNearExhaustionPercent) {
    alerts.push({
      type: "BUDGET_NEAR_EXHAUSTION",
      severity: "WARNING",
      message: `${clientLabel}: verba ${percentConsumedDisplay.toFixed(0)}% consumida.`,
      contextKey: "BUDGET_NEAR_EXHAUSTION",
    });
  }

  return alerts;
}

export function evaluateCostPerResultAlert(
  clientLabel: string,
  metricLabel: string,
  costPerResult: Metric,
  goal: number | null,
): Alert | null {
  if (costPerResult === null || goal === null) return null;
  if (costPerResult <= goal) return null;
  return {
    type: "COST_PER_RESULT_OVER_GOAL",
    severity: "WARNING",
    message: `${clientLabel}: ${metricLabel} acima da meta (meta: ${goal}, atual: ${costPerResult.toFixed(2)}).`,
    contextKey: `COST_PER_RESULT_OVER_GOAL:${metricLabel}`,
  };
}

// "quando disponível" (docs/specs/03-meta-marketing.md §8) — saldo
// financeiro do Meta não é sincronizado nesta sessão (não confundir com
// verba planejada/consumida, docs/DECISIONS.md), então esta função só
// existe para quando esse dado passar a existir; `balance === null`
// nunca gera alerta (ausência, não "saldo zero").
export function evaluateLowBalanceAlert(clientLabel: string, balance: number | null, threshold: number | null): Alert | null {
  if (balance === null || threshold === null) return null;
  if (balance > threshold) return null;
  return {
    type: "LOW_BALANCE",
    severity: "CRITICAL",
    message: `${clientLabel}: saldo financeiro no Meta baixo (${balance}).`,
    contextKey: "LOW_BALANCE",
  };
}

export function evaluateSyncFailureAlert(clientLabel: string, syncStatus: "RUNNING" | "SUCCESS" | "FAILED", syncError: string | null): Alert | null {
  if (syncStatus !== "FAILED") return null;
  return {
    type: "SYNC_FAILED",
    severity: "CRITICAL",
    message: `${clientLabel}: a última sincronização falhou${syncError ? ` (${syncError})` : ""}.`,
    contextKey: "SYNC_FAILED",
  };
}

// Colapsa duplicatas pelo par (type, contextKey) — mantém a primeira
// ocorrência. Só evita repetição DENTRO de uma chamada (ex.: duas contas
// do mesmo cliente gerando o mesmo tipo de alerta); nunca através de
// execuções diferentes (exigiria persistência — pendência registrada em
// docs/PROGRESS.md).
export function dedupeAlerts(alerts: Alert[]): Alert[] {
  const seen = new Set<string>();
  const result: Alert[] = [];
  for (const alert of alerts) {
    const key = `${alert.type}:${alert.contextKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(alert);
  }
  return result;
}
