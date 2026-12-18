import { applyDueAmendments } from "@/lib/contracts/amendments";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { lastMonths } from "@/lib/cockpit/logic";
import { cashFlow, type FlowTitle } from "@/lib/finance/calculations";
import { listEntries, paymentsSince } from "@/lib/finance/entries";
import { getCashBalance } from "@/lib/finance/metrics";
import {
  addMonths,
  buildProjection,
  monthKey,
  type GeneratedKey,
  type ProjectionContract,
  type ProjectionEvent,
  type ProjectionTemplate,
} from "@/lib/finance/projection";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- colunas fora de types/database.ts
type Db = any;

async function all<T>(query: PromiseLike<{ data: unknown; error: unknown; count?: number | null }>, label: string): Promise<T[]> {
  const { data, error, count } = await query;
  if (error) throw new AppError("DATABASE_ERROR", `Falha ao consultar ${label}.`, error);
  assertRowsNotTruncated((data ?? []) as T[], count ?? null, label);
  return (data ?? []) as T[];
}

export async function getProjection(horizonDays = 365): Promise<{ today: string; events: ProjectionEvent[] }> {
  await applyDueAmendments();
  const { organizationId, organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const until = addDays(today, horizonDays);
  const db = (await createClient()) as Db;
  const select = (table: string, columns: string) =>
    db.from(table).select(columns, { count: "exact" }).eq("organization_id", organizationId);
  const monthStart = `${monthKey(today)}-01`;

  const [open, contracts, templates, receivables, payables] = await Promise.all([
    listEntries({ status: "OPEN" }),
    all<ProjectionContract>(
      select("contracts", "id, renewed_from_contract_id, status, billing_type, monthly_value, total_value, billing_day, starts_at, ends_at, client_id, title")
        .eq("status", "ACTIVE"),
      "contratos vigentes",
    ),
    all<ProjectionTemplate>(select("recurring_expense_templates", "*").eq("active", true), "recorrências"),
    // títulos de contrato de qualquer data (valor único) e recorrências do mês em diante
    all<{ contract_id: string | null; recurring_template_id: string | null; competence_date: string }>(
      select("receivables", "contract_id, recurring_template_id, competence_date")
        .or(`contract_id.not.is.null,recurring_template_id.not.is.null`)
        .gte("competence_date", addDays(monthStart, -370)),
      "mensalidades geradas",
    ),
    all<{ recurring_expense_template_id: string; competence_date: string }>(
      select("payables", "recurring_expense_template_id, competence_date")
        .not("recurring_expense_template_id", "is", null)
        .gte("competence_date", monthStart),
      "despesas recorrentes geradas",
    ),
  ]);

  const oneTime = contracts.filter((c) => c.billing_type === "ONE_TIME").map((c) => c.id);
  const oneTimeTitles = oneTime.length
    ? await all<{ contract_id: string; competence_date: string }>(
        select("receivables", "contract_id, competence_date").in("contract_id", oneTime),
        "valores únicos gerados",
      )
    : [];

  const generated: GeneratedKey[] = [
    ...[...receivables, ...oneTimeTitles].map((r) => ({
      contractId: r.contract_id,
      templateId: "recurring_template_id" in r ? (r.recurring_template_id as string | null) : null,
      competenceDate: r.competence_date,
    })),
    ...payables.map((p) => ({ templateId: p.recurring_expense_template_id, competenceDate: p.competence_date })),
  ];

  const events = buildProjection({
    today,
    until,
    contracts,
    templates,
    generated,
    titles: open.map((e) => ({
      id: e.id,
      direction: e.type === "REVENUE" ? "IN" : "OUT",
      date: e.scheduledFor && e.scheduledFor > e.dueDate ? e.scheduledFor : e.dueDate,
      open: Math.max(Math.round((e.amount - e.paid) * 100), 0) / 100,
      label: e.description,
      clientId: e.clientId,
      source: e.source === "IMPORTED" ? "MANUAL" : e.source,
    })),
  });
  return { today, events };
}

// Saldo de hoje + eventos: base única para Fluxo, Dashboard e Cockpit.
export async function getCashForecast() {
  const [{ today, events }, balance] = await Promise.all([
    getProjection(),
    getCashBalance(dateInTimezone((await getTenantContext()).organization.timezone)),
  ]);
  return { today, events, balance };
}

// Fluxo mensal: 3 meses realizados (com o atual) e os 12 seguintes previstos.
export async function getCashFlow() {
  const forecast = await getCashForecast();
  const { today, events } = forecast;
  const months = [
    ...lastMonths(today, 3).map((m) => m.month),
    ...Array.from({ length: 12 }, (_, i) => addMonths(monthKey(today), i + 1)),
  ];
  const payments = await paymentsSince(`${months[0]}-01`);
  const titles: FlowTitle[] = events.map((e) => ({ direction: e.direction, date: e.date, open: e.amount }));
  return { ...forecast, ...cashFlow(months, payments, titles, today) };
}
