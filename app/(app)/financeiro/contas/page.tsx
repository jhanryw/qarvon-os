import Link from "next/link";
import { listFinancialAccounts, listFinancialCategories, listCostCenters } from "@/lib/finance/queries";
import { FinanceSetupPanel } from "./finance-setup-panel";

export default async function FinanceSetupPage() {
  const [accounts, categories, costCenters] = await Promise.all([
    listFinancialAccounts(),
    listFinancialCategories(),
    listCostCenters(),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-6 text-xl font-semibold text-foreground">Contas, categorias e centros de custo</h1>
      <FinanceSetupPanel initialAccounts={accounts} initialCategories={categories} initialCostCenters={costCenters} />
    </div>
  );
}
