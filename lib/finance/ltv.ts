// LTV: regras puras. O histórico informado nunca vira lançamento.
import { sumMoney, toCents } from "@/lib/finance/calculations";
import type { ProjectionEvent } from "@/lib/finance/projection";

export const DEFAULT_CUTOFF = "2027-01-01";

export interface LtvRecord {
  historical_amount: string;
  cutoff_date: string;
  source: string;
  notes: string | null;
  acquisition_cost?: string | null;
  reverted_at?: string | null;
  created_at: string;
}

export interface LtvResult {
  cutoff: string;
  historical: number;
  system: number;
  total: number;
  // recebido no sistema antes do marco: fica fora do total (o histórico cobre)
  beforeCutoff: number;
  contracted: number;
  contractedUntil: string | null;
  openEnded: boolean;
  projected: number | null;
  projectedReason: string | null;
}

export function computeLtv(input: {
  record: LtvRecord | null;
  // recebimentos operacionais não estornados do cliente
  receipts: Array<{ paid_at: string; amount: string }>;
  events: ProjectionEvent[]; // previsão do cliente
  contracts: Array<{ status: string; billing_type: string; ends_at: string | null }>;
  horizonEnd: string;
}): LtvResult {
  const cutoff = input.record?.cutoff_date ?? DEFAULT_CUTOFF;
  const historical = Number(input.record?.historical_amount ?? 0);
  const system = sumMoney(input.receipts.filter((r) => r.paid_at >= cutoff).map((r) => r.amount));
  const beforeCutoff = sumMoney(input.receipts.filter((r) => r.paid_at < cutoff).map((r) => r.amount));
  const total = (toCents(historical) + toCents(system)) / 100;
  const active = input.contracts.filter((c) => c.status === "ACTIVE");
  const openEnded = active.some((c) => c.billing_type === "RECURRING" && !c.ends_at);
  const contracted = sumMoney(
    input.events.filter((e) => e.source === "CONTRACT" && !e.overdue && e.date <= input.horizonEnd).map((e) => e.amount),
  );
  const projectedReason =
    active.length === 0
      ? "Sem contrato vigente."
      : openEnded
        ? "Há contrato sem data de término: sem premissa de duração."
        : null;
  return {
    cutoff,
    historical,
    system,
    total,
    beforeCutoff,
    contracted,
    contractedUntil: active.length ? input.horizonEnd : null,
    openEnded,
    projected: projectedReason ? null : (toCents(total) + toCents(contracted)) / 100,
    projectedReason,
  };
}

export function relationshipMonths(start: string, today: string): number {
  const [sy, sm, sd] = start.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return Math.max((ty - sy) * 12 + (tm - sm) - (td < sd ? 1 : 0), 0);
}
