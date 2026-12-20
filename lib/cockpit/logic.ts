// Regras puras do Cockpit (sem I/O), testáveis isoladamente.
import { addDays } from "@/lib/meta-marketing/dates";
import { firstDayOfMonth } from "@/lib/utils/periods";
import {
  GOAL_METRICS,
  type AttentionItem,
  type CockpitSnapshot,
  type Goal,
  type GoalProgress,
  type Indicator,
  type IndicatorStatus,
  type Priority,
  type SyncState,
} from "@/lib/cockpit/types";

export const PERIODS = { mes: "Mês atual", "7": "7 dias", "30": "30 dias", "90": "90 dias" } as const;
export type PeriodKey = keyof typeof PERIODS;

export function resolvePeriod(key: string | undefined, today: string) {
  const period: PeriodKey = key && key in PERIODS ? (key as PeriodKey) : "mes";
  const from = period === "mes" ? firstDayOfMonth(today) : addDays(today, -(Number(period) - 1));
  const days = daysInclusive(from, today);
  const previousTo = addDays(from, -1);
  return {
    key: period,
    from,
    to: today,
    label: PERIODS[period],
    previous: { from: addDays(previousTo, -(days - 1)), to: previousTo },
  };
}

export function daysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export function lastMonths(today: string, count: number): Array<{ month: string; from: string; to: string }> {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, month - count + i + 1, 0)).toISOString().slice(0, 10);
    return { month: start.slice(0, 7), from: start, to: end < today ? end : today };
  });
}

export function variation(indicator: Indicator): number | null {
  const { value, previous, status } = indicator;
  if (status !== "OK" || value === null || previous === null || previous === undefined || previous === 0) return null;
  return (value - previous) / Math.abs(previous);
}

// Projeção linear só com base mínima: 14 dias observados e 25% do período.
export const MIN_PROJECTION_DAYS = 14;

export function goalProgress(
  goal: Goal,
  measured: { value: number | null; status: IndicatorStatus; reason?: string },
  today: string,
): GoalProgress {
  const base = { ...goal, actual: measured.value, status: measured.status, reason: measured.reason };
  if (today < goal.startsOn) {
    return { ...base, actual: null, percent: null, gap: null, projection: null, state: "NOT_STARTED" };
  }
  if (measured.value === null) {
    return { ...base, percent: null, gap: null, projection: null, state: "UNKNOWN" };
  }
  const attained = measured.value >= goal.target;
  const ended = today > goal.endsOn;
  const elapsed = daysInclusive(goal.startsOn, ended ? goal.endsOn : today);
  const total = daysInclusive(goal.startsOn, goal.endsOn);
  const canProject =
    !ended &&
    GOAL_METRICS[goal.metric].cumulative &&
    measured.status === "OK" &&
    measured.value > 0 &&
    elapsed >= MIN_PROJECTION_DAYS &&
    elapsed / total >= 0.25;
  return {
    ...base,
    percent: measured.value / goal.target,
    gap: Math.max(goal.target - measured.value, 0),
    projection: canProject ? (measured.value / elapsed) * total : null,
    state: attained ? "ATTAINED" : ended ? "MISSED" : "IN_PROGRESS",
  };
}

const RANK: Record<Priority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };

export function sortAttention(items: AttentionItem[]): AttentionItem[] {
  return [...items].sort((a, b) => RANK[a.priority] - RANK[b.priority]);
}

export const JOBS: Record<string, { label: string; maxAgeHours: number }> = {
  "meta-marketing-sync": { label: "Sincronização Meta", maxAgeHours: 3 },
  "financial-generation": { label: "Geração financeira", maxAgeHours: 26 },
  "form-capi-retry": { label: "Reenvio de eventos Meta (CAPI)", maxAgeHours: 1 },
  "contract-amendments": { label: "Aditivos de contrato", maxAgeHours: 26 },
  "production-recurrence": { label: "Recorrência de produção", maxAgeHours: 26 },
};

export function syncStates(
  rows: Array<{
    job_name: string;
    last_started_at: string;
    last_status: string;
    last_success_at: string | null;
    last_error_code: string | null;
  }> | null,
  now: Date,
): SyncState[] {
  return Object.entries(JOBS).map(([name, { label, maxAgeHours }]) => {
    const row = rows?.find((r) => r.job_name === name);
    const base = { name: label, lastRunAt: row?.last_started_at ?? null, lastSuccessAt: row?.last_success_at ?? null };
    if (!rows) return { ...base, status: "UNAVAILABLE" as const, detail: "Não foi possível consultar as execuções." };
    if (!row) return { ...base, status: "UNAVAILABLE" as const, detail: "Nenhuma execução registrada." };
    if (row.last_status === "FAILED" || row.last_status === "PARTIAL") {
      return { ...base, status: "PARTIAL" as const, detail: `Última execução com erro (${row.last_error_code ?? "sem código"}).` };
    }
    const age = row.last_success_at ? (now.getTime() - Date.parse(row.last_success_at)) / 3_600_000 : Infinity;
    if (age > maxAgeHours) return { ...base, status: "STALE" as const, detail: `Sem sucesso há mais de ${maxAgeHours} h.` };
    return { ...base, status: "OK" as const, detail: "Em dia." };
  });
}

// Briefing determinístico: só reorganiza o que o snapshot já mede.
export function buildBriefing(snapshot: CockpitSnapshot): Array<{ title: string; lines: string[] }> {
  const indicators = snapshot.sections.flatMap((s) => s.indicators);
  const changes = indicators
    .map((indicator) => ({ indicator, change: variation(indicator) }))
    .filter((c): c is { indicator: Indicator; change: number } => c.change !== null && Math.abs(c.change) >= 0.05)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 3)
    .map(({ indicator, change }) => {
      const good = (change > 0) === (indicator.higherIsBetter !== false);
      return `${indicator.label}: ${change > 0 ? "+" : ""}${Math.round(change * 100)}% contra o período anterior (${good ? "favorável" : "desfavorável"}).`;
    });
  const critical = snapshot.attention.filter((a) => a.priority === "CRITICAL");
  const goals = snapshot.goals;
  const notSynced = snapshot.syncs.filter((s) => s.status !== "OK");
  const unavailable = indicators.filter((i) => i.status === "UNAVAILABLE").length;
  const stale = indicators.filter((i) => i.status === "STALE").length;

  return [
    { title: "Variações", lines: changes.length ? changes : ["Sem variação relevante com base comparável."] },
    {
      title: "Exige decisão",
      lines: critical.length
        ? critical.slice(0, 3).map((a) => `${a.title} — ${a.evidence}`)
        : [`Nenhum item crítico. ${snapshot.attention.length} item(ns) em acompanhamento.`],
    },
    {
      title: "Metas",
      lines:
        goals === null
          ? ["Metas indisponíveis."]
          : goals.length === 0
            ? ["Nenhuma meta cadastrada."]
            : [
                `${goals.filter((g) => g.state === "ATTAINED").length} atingida(s), ${goals.filter((g) => g.state === "IN_PROGRESS").length} em andamento, ${goals.filter((g) => g.state === "MISSED").length} não atingida(s).`,
              ],
    },
    {
      title: "Dados",
      lines: [
        notSynced.length ? `Rotinas com problema: ${notSynced.map((s) => s.name).join(", ")}.` : "Rotinas em dia.",
        `${unavailable} indicador(es) indisponível(is), ${stale} desatualizado(s).`,
      ],
    },
  ];
}
