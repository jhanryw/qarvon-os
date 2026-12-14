import type { Portfolio } from "@/lib/finance/portfolio";
// Contrato de dados do Executive Cockpit. É também a entrada prevista para
// uma futura camada de interpretação por IA (somente leitura): nada aqui
// depende de React ou do banco.
export type IndicatorStatus = "OK" | "PARTIAL" | "STALE" | "UNAVAILABLE";
export type Unit = "money" | "count" | "percent";

export interface Indicator {
  key: string;
  label: string;
  value: number | null; // null quando UNAVAILABLE — nunca zero no lugar
  unit: Unit;
  currency?: string;
  status: IndicatorStatus;
  definition: string;
  period: string;
  source: string;
  updatedAt: string | null;
  reason?: string;
  href?: string;
  previous?: number | null; // mesmo indicador no período anterior
  higherIsBetter?: boolean;
}

export type Priority = "CRITICAL" | "HIGH" | "MEDIUM";

export interface AttentionItem {
  priority: Priority;
  origin: string;
  title: string;
  evidence: string;
  href: string;
}

export const GOAL_METRICS = {
  MRR: { label: "MRR", unit: "money", cumulative: false },
  RECEIVED_REVENUE: { label: "Receita recebida", unit: "money", cumulative: true },
  CASH: { label: "Caixa", unit: "money", cumulative: false },
  NEW_CONTRACTS: { label: "Novos contratos", unit: "count", cumulative: true },
  LEADS: { label: "Leads comerciais", unit: "count", cumulative: true },
  OPERATING_RESULT: { label: "Resultado operacional", unit: "money", cumulative: true },
} as const;
export type GoalMetric = keyof typeof GOAL_METRICS;

export interface Goal {
  id: string;
  metric: GoalMetric;
  target: number;
  ownerName: string;
  startsOn: string;
  endsOn: string;
}

export interface GoalProgress extends Goal {
  actual: number | null;
  status: IndicatorStatus;
  reason?: string;
  percent: number | null;
  gap: number | null; // quanto falta (0 se atingida)
  projection: number | null; // estimativa linear; null sem base suficiente
  state: "ATTAINED" | "IN_PROGRESS" | "MISSED" | "NOT_STARTED" | "UNKNOWN";
}

export interface SyncState {
  name: string;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  status: IndicatorStatus;
  detail: string;
}

export interface MonthPoint {
  month: string; // YYYY-MM
  received: number | null;
  paid: number | null;
}

export interface Section {
  key: string;
  title: string;
  href: string;
  indicators: Indicator[];
  notes?: string[];
}

export interface CockpitSnapshot {
  portfolio: Portfolio | null;
  generatedAt: string;
  today: string;
  period: { from: string; to: string; label: string };
  sections: Section[];
  history: MonthPoint[];
  lossReasons: Array<{ reason: string; count: number }>;
  attention: AttentionItem[];
  goals: GoalProgress[] | null; // null = não foi possível consultar
  syncs: SyncState[];
}
