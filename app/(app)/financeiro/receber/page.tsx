import Link from "next/link";
import { listReceivables, listFinancialAccounts, listFinancialCategories } from "@/lib/finance/queries";
import { listClients } from "@/lib/clients/queries";
import { ReceivablesPanel } from "./receivables-panel";

export default async function ReceivablesPage() {
  const [receivables, accounts, clientsResult, categories] = await Promise.all([
    listReceivables(),
    listFinancialAccounts({ activeOnly: true }),
    listClients({ pageSize: 100 }),
    listFinancialCategories({ kind: "REVENUE" }),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-6 text-xl font-semibold text-foreground">Contas a receber</h1>
      <ReceivablesPanel
        initialReceivables={receivables}
        accounts={accounts}
        clients={clientsResult.clients}
        categories={categories}
      />
    </div>
  );
}
