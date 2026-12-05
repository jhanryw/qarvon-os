import Link from "next/link";
import { listPayables, listFinancialAccounts, listFinancialCategories, listCostCenters } from "@/lib/finance/queries";
import { listClients } from "@/lib/clients/queries";
import { PayablesPanel } from "./payables-panel";

export default async function PayablesPage() {
  const [payables, accounts, categories, costCenters, clientsResult] = await Promise.all([
    listPayables(),
    listFinancialAccounts({ activeOnly: true }),
    listFinancialCategories({ kind: "EXPENSE" }),
    listCostCenters(),
    listClients({ pageSize: 100 }),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-6 text-xl font-semibold text-foreground">Contas a pagar</h1>
      <PayablesPanel
        initialPayables={payables}
        accounts={accounts}
        categories={categories}
        costCenters={costCenters}
        clients={clientsResult.clients}
      />
    </div>
  );
}
