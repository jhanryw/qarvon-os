import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { listEntries } from "@/lib/finance/entries";
import { getProjection } from "@/lib/finance/projection-queries";
import { addMonths, monthKey } from "@/lib/finance/projection";
import { computePortfolio, type Portfolio, type PortfolioContract } from "@/lib/finance/portfolio";
import type { LtvRecord } from "@/lib/finance/ltv";
import { dateInTimezone } from "@/lib/meta-marketing/dates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts
type Db = any;

export async function getPortfolio(): Promise<Portfolio> {
  const { organizationId, organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const revenueFrom = `${addMonths(monthKey(today), -11)}-01`;
  const db = (await createClient()) as Db;
  const select = async <T>(table: string, columns: string): Promise<T[]> => {
    const { data, error, count } = await db.from(table).select(columns, { count: "exact" }).eq("organization_id", organizationId);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular o LTV da carteira.", error);
    assertRowsNotTruncated((data ?? []) as T[], count, "LTV da carteira");
    return (data ?? []) as T[];
  };

  const [clients, records, contracts, splits, categories, entries, projection] = await Promise.all([
    select<{ id: string; trade_name: string; status: "ACTIVE" | "PAUSED" | "CHURNED"; segment: string | null; is_internal: boolean; relationship_started_at: string | null; relationship_ended_at: string | null }>(
      "clients", "id, trade_name, status, segment, is_internal, relationship_started_at, relationship_ended_at"),
    select<LtvRecord & { client_id: string; acquisition_cost: string | null; reverted_at: string | null }>("client_ltv_records", "*"),
    select<PortfolioContract>("contracts", "client_id, status, billing_type, starts_at, ends_at"),
    select<{ receivable_id: string; category_id: string | null; amount: string }>("receivable_category_splits", "receivable_id, category_id, amount"),
    select<{ id: string; name: string; dre_group: string }>("financial_categories", "id, name, dre_group"),
    listEntries({ type: "REVENUE" }),
    getProjection(),
  ]);

  const category = new Map(categories.map((c) => [c.id, c]));
  const operating = entries.filter((e) => e.status !== "CANCELLED" && category.get(e.categoryId ?? "")?.dre_group !== "NON_OPERATING");
  const splitsByTitle = new Map<string, typeof splits>();
  for (const s of splits) splitsByTitle.set(s.receivable_id, [...(splitsByTitle.get(s.receivable_id) ?? []), s]);

  return computePortfolio({
    today,
    clients: clients.map((c) => ({
      id: c.id, name: c.trade_name, status: c.status, segment: c.segment, isInternal: c.is_internal,
      relationshipStartedAt: c.relationship_started_at,
      relationshipEndedAt: c.relationship_ended_at,
    })),
    records: records.filter((r) => !r.reverted_at).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    contracts,
    events: projection.events,
    receipts: operating.flatMap((e) => {
      if (!e.clientId) return [];
      // categoria única do título, ou o rateio completo do contrato
      const rows = splitsByTitle.get(e.id);
      const split = rows?.every((r) => r.category_id)
        ? rows.map((r) => ({ category: category.get(r.category_id!)?.name ?? "Categoria", amount: r.amount }))
        : !rows && e.categoryId
          ? [{ category: category.get(e.categoryId)?.name ?? "Categoria", amount: String(e.amount) }]
          : [];
      return e.payments.filter((p) => !p.reversed_at).map((p) => ({
        clientId: e.clientId!, paidAt: p.paid_at, amount: p.amount, split, titleAmount: String(e.amount),
      }));
    }),
    revenue: operating.filter((e) => e.competenceDate >= revenueFrom && e.competenceDate <= today)
      .map((e) => ({ clientId: e.clientId, amount: String(e.amount) })),
    revenueFrom,
  });
}
