// Projeção de caixa e origem das receitas futuras. Puro (sem banco): usado no
// servidor e nas simulações do navegador. Nada aqui grava lançamentos.
import { supersededContracts, toCents, type RenewableContract } from "@/lib/finance/calculations";
import { addDays } from "@/lib/meta-marketing/dates";

export const HORIZONS = [30, 60, 90, 180, 365] as const;

export type EventSource = "CONTRACT" | "RECURRENCE" | "MANUAL";

export interface ProjectionEvent {
  key: string;
  direction: "IN" | "OUT";
  date: string;
  amount: number; // saldo ainda não liquidado
  label: string;
  clientId: string | null;
  source: EventSource;
  generated: boolean; // false = ocorrência prevista, sem lançamento
  overdue: boolean;
}

export interface ProjectionContract extends RenewableContract {
  client_id: string;
  title?: string;
  total_value: string | null;
  billing_day: number | null;
  ends_at: string | null;
}

export interface ProjectionTemplate {
  id: string;
  kind: "EXPENSE" | "REVENUE";
  description: string | null;
  supplier_name: string | null;
  client_id: string | null;
  amount: string;
  due_day: number;
  starts_at: string;
  ends_at: string | null;
  active: boolean;
}

export interface OpenTitle {
  id: string;
  direction: "IN" | "OUT";
  date: string; // maior entre vencimento e agendamento
  open: number;
  label: string;
  clientId: string | null;
  source: EventSource;
}

// Todo título já existente (inclusive pago/cancelado) impede a previsão da
// mesma origem na mesma competência.
export interface GeneratedKey {
  contractId?: string | null;
  templateId?: string | null;
  competenceDate: string;
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function dayInMonth(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

// mesma regra por mês-calendário da geração mensal
export function runsInMonth(item: { starts_at: string | null; ends_at: string | null }, month: string): boolean {
  return (!item.starts_at || monthKey(item.starts_at) <= month) && (!item.ends_at || monthKey(item.ends_at) >= month);
}

export function buildProjection(input: {
  today: string;
  until: string;
  titles: OpenTitle[];
  generated: GeneratedKey[];
  contracts: ProjectionContract[];
  templates: ProjectionTemplate[];
}): ProjectionEvent[] {
  const { today, until } = input;
  const events: ProjectionEvent[] = input.titles
    .filter((t) => t.open > 0 && t.date <= until)
    .map((t) => ({
      key: t.id,
      direction: t.direction,
      date: t.date,
      amount: t.open,
      label: t.label,
      clientId: t.clientId,
      source: t.source,
      generated: true,
      overdue: t.date < today,
    }));

  const done = new Set(
    input.generated.map((g) => `${g.contractId ?? g.templateId}:${monthKey(g.competenceDate)}`),
  );
  const contractsWithTitle = new Set(input.generated.map((g) => g.contractId));
  const superseded = supersededContracts(input.contracts);
  const months: string[] = [];
  for (let m = monthKey(today); m <= monthKey(until); m = addMonths(m, 1)) months.push(m);

  function expected(e: Omit<ProjectionEvent, "generated" | "overdue" | "date">, date: string) {
    if (date > until) return;
    // ainda não gerada e com data já passada no mês: esperada hoje, não é título vencido
    events.push({ ...e, date: date < today ? today : date, generated: false, overdue: false });
  }

  for (const c of input.contracts) {
    if (c.status !== "ACTIVE") continue;
    const label = c.title ?? "Contrato";
    const base = { direction: "IN" as const, label, clientId: c.client_id, source: "CONTRACT" as const };
    if (c.billing_type === "ONE_TIME") {
      if (c.total_value && c.starts_at && !contractsWithTitle.has(c.id)) {
        expected({ ...base, key: `c:${c.id}`, amount: Number(c.total_value) }, c.starts_at);
      }
      continue;
    }
    if (!c.monthly_value) continue;
    const renewedSince = superseded.get(c.id);
    for (const month of months) {
      if (!runsInMonth(c, month) || done.has(`${c.id}:${month}`)) continue;
      if (renewedSince !== undefined && monthKey(renewedSince) <= month) continue;
      expected({ ...base, key: `c:${c.id}:${month}`, amount: Number(c.monthly_value) }, dayInMonth(month, c.billing_day ?? 5));
    }
  }

  for (const t of input.templates) {
    if (!t.active) continue;
    for (const month of months) {
      if (!runsInMonth(t, month) || done.has(`${t.id}:${month}`)) continue;
      expected(
        {
          key: `r:${t.id}:${month}`,
          direction: t.kind === "REVENUE" ? "IN" : "OUT",
          amount: Number(t.amount),
          label: t.description ?? t.supplier_name ?? (t.kind === "REVENUE" ? "Receita recorrente" : "Despesa recorrente"),
          clientId: t.client_id,
          source: "RECURRENCE",
        },
        dayInMonth(month, t.due_day),
      );
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export interface Scenario {
  // "sem inadimplência": vencidos a receber entram como recebidos hoje
  includeOverdue?: boolean;
  // simulação: valor/data de recebimento esperado, só para entradas
  adjustments?: Record<string, { amount?: number; date?: string }>;
}

export interface HorizonResult {
  days: number;
  until: string;
  inflow: number;
  outflow: number;
  balance: number;
}

export function projectHorizons(
  events: ProjectionEvent[],
  balance: number,
  today: string,
  scenario: Scenario = {},
): { horizons: HorizonResult[]; overdueIn: number; overdueOut: number } {
  let overdueIn = 0;
  let overdueOut = 0;
  const flows: Array<{ date: string; cents: number }> = [];
  for (const e of events) {
    const change = e.direction === "IN" ? scenario.adjustments?.[e.key] : undefined;
    const cents = toCents(change?.amount ?? e.amount);
    if (e.overdue && e.direction === "IN") {
      overdueIn += toCents(e.amount);
      // ajuste manual de um vencido = expectativa informada de recebê-lo
      if (!change && !scenario.includeOverdue) continue;
    }
    if (e.overdue && e.direction === "OUT") overdueOut += cents; // continua devido
    const date = change?.date ?? e.date;
    flows.push({ date: date < today ? today : date, cents: e.direction === "IN" ? cents : -cents });
  }
  const horizons = HORIZONS.map((days) => {
    const until = addDays(today, days);
    let inflow = 0;
    let outflow = 0;
    for (const f of flows) {
      if (f.date > until) continue;
      if (f.cents >= 0) inflow += f.cents;
      else outflow -= f.cents;
    }
    return { days, until, inflow: inflow / 100, outflow: outflow / 100, balance: (toCents(balance) + inflow - outflow) / 100 };
  });
  return { horizons, overdueIn: overdueIn / 100, overdueOut: overdueOut / 100 };
}

// Receita recorrente NÃO contratual: modelos de receita vigentes na data.
export function computeNonContractRecurring(templates: ProjectionTemplate[], asOf: string): number {
  const month = monthKey(asOf);
  return (
    templates
      .filter((t) => t.kind === "REVENUE" && t.active && runsInMonth(t, month))
      .reduce((cents, t) => cents + toCents(t.amount), 0) / 100
  );
}
