import Link from "next/link";
import { z } from "zod";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { listEntries, type EntryFilters, type EntryStatus } from "@/lib/finance/entries";
import { listCostCenters, listFinancialAccounts, listFinancialCategories } from "@/lib/finance/queries";
import { listClients } from "@/lib/clients/queries";
import { EntriesPanel } from "./entries-panel";

const uuid = z.string().uuid();
const day = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES: EntryStatus[] = ["PENDING", "SCHEDULED", "OVERDUE", "PARTIAL", "PAID", "CANCELLED"];

export default async function EntriesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const [year, month] = today.split("-").map(Number);

  // sem parâmetro = mês corrente; parâmetro vazio = sem limite
  const from = params.from ?? `${today.slice(0, 7)}-01`;
  const to = params.to ?? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const id = (value?: string) => (value && uuid.safeParse(value).success ? value : undefined);
  const filters: EntryFilters = {
    from: day.test(from) ? from : undefined,
    to: day.test(to) ? to : undefined,
    basis: params.basis === "competence" ? "competence" : "due",
    type: params.type === "REVENUE" || params.type === "EXPENSE" ? params.type : undefined,
    status: params.status === "OPEN" ? "OPEN" : STATUSES.find((s) => s === params.status),
    categoryId: id(params.categoryId),
    accountId: id(params.accountId),
    clientId: params.clientId === "none" ? "none" : id(params.clientId),
  };

  const [entries, accounts, categories, costCenters, clients] = await Promise.all([
    listEntries(filters),
    listFinancialAccounts(),
    listFinancialCategories(),
    listCostCenters({ activeOnly: true }),
    listClients({ pageSize: 100 }),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold text-foreground">Lançamentos</h1>
        <p className="text-xs text-foreground-muted">
          <Link href="/financeiro/importar" className="hover:underline">Importar planilha</Link>
          {" · "}
          <Link href="/financeiro/implantacao" className="hover:underline">Virada financeira 2027</Link>
        </p>
      </div>
      <EntriesPanel
        key={JSON.stringify(params)}
        entries={entries}
        filters={{ ...filters, from: filters.from ?? "", to: filters.to ?? "" }}
        accounts={accounts}
        categories={categories}
        costCenters={costCenters}
        clients={clients.clients.map((c) => ({
          id: c.id,
          name: c.trade_name,
          internal: !!(c as { is_internal?: boolean }).is_internal,
        }))}
        today={today}
        openNew={params.novo === "1"}
      />
    </div>
  );
}
