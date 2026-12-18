import { applyDueAmendments } from "@/lib/contracts/amendments";
// Perfil financeiro do cliente: compõe as mesmas regras das métricas gerais.
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { addDays } from "@/lib/meta-marketing/dates";
import { computeMrr, sumMoney, type MrrContract } from "@/lib/finance/calculations";
import { listEntries, type Entry } from "@/lib/finance/entries";
import { computeNonContractRecurring, type ProjectionTemplate } from "@/lib/finance/projection";
import { getProjection } from "@/lib/finance/projection-queries";
import { computeLtv, type LtvRecord } from "@/lib/finance/ltv";
import { listFinancialCategories } from "@/lib/finance/queries";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts
type Db = any;

export async function getClientFinance(clientId: string, relationshipStartedAt: string | null) {
  await applyDueAmendments();
  const { organizationId } = await getTenantContext();
  const db = (await createClient()) as Db;
  const select = async <T>(table: string, columns: string): Promise<T[]> => {
    const { data, error, count } = await db
      .from(table)
      .select(columns, { count: "exact" })
      .eq("organization_id", organizationId)
      .eq("client_id", clientId);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar o financeiro do cliente.", error);
    assertRowsNotTruncated((data ?? []) as T[], count, "Financeiro do cliente");
    return (data ?? []) as T[];
  };

  const [entries, categories, contracts, templates, records, projection] = await Promise.all([
    listEntries({ clientId }),
    listFinancialCategories(),
    select<MrrContract & { title: string }>("contracts", "id, renewed_from_contract_id, client_id, billing_type, status, monthly_value, starts_at, ends_at, title"),
    select<ProjectionTemplate>("recurring_expense_templates", "*"),
    select<LtvRecord>("client_ltv_records", "*"),
    getProjection(),
  ]);
  const { today } = projection;

  const nonOperating = new Set(categories.filter((c) => c.dre_group === "NON_OPERATING").map((c) => c.id));
  const operating = entries.filter((e) => e.status !== "CANCELLED" && !nonOperating.has(e.categoryId ?? ""));
  const revenues = operating.filter((e) => e.type === "REVENUE");
  const expenses = operating.filter((e) => e.type === "EXPENSE");
  const receipts = revenues.flatMap((e) => e.payments.filter((p) => !p.reversed_at));

  // vigência: maior término dos contratos ativos; sem término, 12 meses
  const ends = contracts.filter((c) => c.status === "ACTIVE").map((c) => c.ends_at);
  const horizonEnd = ends.length && ends.every(Boolean) ? (ends as string[]).sort().at(-1)! : addDays(today, 365);
  const events = (horizonEnd > addDays(today, 365) ? (await getProjection(daysUntil(today, horizonEnd))).events : projection.events)
    .filter((e) => e.clientId === clientId);

  const record = records.filter((r) => !r.reverted_at).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const contractStart = contracts
    .filter((c) => c.status !== "DRAFT" && c.starts_at)
    .map((c) => c.starts_at!)
    .sort()[0];
  const start = relationshipStartedAt ?? contractStart ?? null;

  const byMonth = new Map<string, { revenue: Entry[]; expense: Entry[] }>();
  for (const e of operating) {
    const month = e.competenceDate.slice(0, 7);
    const row = byMonth.get(month) ?? { revenue: [], expense: [] };
    row[e.type === "REVENUE" ? "revenue" : "expense"].push(e);
    byMonth.set(month, row);
  }
  const revenueTotal = sumMoney(revenues.map((e) => e.amount));
  const expenseTotal = sumMoney(expenses.map((e) => e.amount));

  return {
    today,
    monthlyContract: computeMrr(contracts, today),
    monthlyOther: computeNonContractRecurring(templates, today),
    relationshipStart: start,
    relationshipFromContract: !relationshipStartedAt && !!contractStart,
    revenueTotal,
    received: sumMoney(receipts.map((p) => p.amount)),
    expenseTotal,
    margin: (Math.round(revenueTotal * 100) - Math.round(expenseTotal * 100)) / 100,
    hasDirectCosts: expenses.length > 0,
    overdue: sumMoney(revenues.filter((e) => e.status === "OVERDUE").map((e) => Math.max(e.amount - e.paid, 0))),
    months: [...byMonth]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, v]) => ({
        month,
        revenue: sumMoney(v.revenue.map((e) => e.amount)),
        expense: sumMoney(v.expense.map((e) => e.amount)),
      })),
    record,
    ltv: computeLtv({ record, receipts, events, contracts, horizonEnd }),
  };
}

function daysUntil(from: string, to: string): number {
  return Math.ceil((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
