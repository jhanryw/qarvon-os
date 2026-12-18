import Link from "next/link";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { syncStates } from "@/lib/cockpit/logic";
import { buildChecklist } from "@/lib/finance/checklist";
import { ConfirmToggle } from "./confirm-toggle";

async function loadChecklist() {
  const { organizationId } = await getTenantContext();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts
  const db = (await createClient()) as any;
  const rows = async (table: string, columns: string) => {
    const { data, error } = await db.from(table).select(columns).eq("organization_id", organizationId);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao montar o checklist.", error);
    return data as Array<Record<string, string | boolean | null>>;
  };
  const count = async (table: string, apply: (q: ReturnType<typeof db.from>) => unknown) => {
    const query = db.from(table).select("id", { count: "exact", head: true }).eq("organization_id", organizationId);
    const { count: total, error } = (await apply(query)) as { count: number | null; error: unknown };
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao montar o checklist.", error);
    return total ?? 0;
  };
  const oldOpen = (table: string) =>
    count(table, (q) => q.lt("competence_date", "2027-01-01").not("status", "in", "(PAID,CANCELLED)"));

  const [accounts, contracts, templates, categories, clients, ltv, confirmations, oldReceivables, oldPayables, jobs] =
    await Promise.all([
      rows("financial_accounts", "active, opening_date"),
      rows("contracts", "status, billing_type, ends_at"),
      rows("recurring_expense_templates", "kind, active"),
      rows("financial_categories", "active"),
      rows("clients", "id, status, is_internal, relationship_started_at"),
      rows("client_ltv_records", "client_id, reverted_at"),
      rows("finance_checklist_confirmations", "item"),
      oldOpen("receivables"),
      oldOpen("payables"),
      db.rpc("cockpit_job_status"),
    ]);

  const active = accounts.filter((a) => a.active);
  const recurring = contracts.filter((c) => c.status === "ACTIVE" && c.billing_type === "RECURRING");
  const covered = new Set(ltv.filter((l) => !l.reverted_at).map((l) => l.client_id));
  const older = clients.filter(
    (c) => !c.is_internal && c.status !== "CHURNED" &&
      !(typeof c.relationship_started_at === "string" && c.relationship_started_at >= "2027-01-01"),
  );

  return buildChecklist(
    {
      accounts: active.length,
      accountsWithOpening: active.filter((a) => a.opening_date).length,
      activeContracts: recurring.length,
      contractsWithoutEnd: recurring.filter((c) => !c.ends_at).length,
      recurringRevenue: templates.filter((t) => t.active && t.kind === "REVENUE").length,
      recurringExpense: templates.filter((t) => t.active && t.kind === "EXPENSE").length,
      oldReceivables,
      oldPayables,
      categories: categories.filter((c) => c.active).length,
      ltvClients: older.length,
      ltvCovered: older.filter((c) => covered.has(c.id)).length,
      jobs: jobs.error || !jobs.data?.length
        ? null
        : syncStates(jobs.data, new Date())
            .filter((j) => j.name !== "Sincronização Meta")
            .map((j) => ({ name: j.name, ok: j.status === "OK", detail: j.detail })),
    },
    confirmations.map((c) => c.item as string),
  );
}

export default async function ChecklistPage() {
  let items;
  try {
    items = await loadChecklist();
  } catch (error) {
    const cause = (error instanceof AppError ? error.cause : null) as { code?: string; message?: string } | null;
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold text-foreground">Virada financeira de 2027</h1>
        <p role="alert" className="mt-3 rounded-md border border-red-300 p-3 text-sm text-red-700">
          Não foi possível montar o checklist [{cause?.code ?? "sem código"}] {(cause?.message ?? (error instanceof Error ? error.message : "")).slice(0, 160)}
        </p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold text-foreground">Virada financeira de 2027</h1>
      <p className="mb-4 text-sm text-foreground-muted">
        {items.filter((i) => i.done).length} de {items.length} itens concluídos. Nada de 2026 é apagado; os períodos
        anteriores continuam disponíveis nos filtros.
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                {item.done ? "✓" : "○"} {item.label}
                <span className="ml-2 text-xs font-normal text-foreground-muted">{item.done ? "concluído" : "pendente"}</span>
              </p>
              <Link href={item.href} className="text-xs text-foreground-muted hover:underline">{item.detail}</Link>
            </div>
            {item.manual && <ConfirmToggle item={item.manual} done={item.done} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
