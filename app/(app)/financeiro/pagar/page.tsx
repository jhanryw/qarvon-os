import Link from "next/link";
import { listPayables, listFinancialAccounts } from "@/lib/finance/queries";
import { PayablesPanel } from "./payables-panel";

export default async function PayablesPage() {
  const [payables, accounts] = await Promise.all([
    listPayables(),
    listFinancialAccounts({ activeOnly: true }),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-6 text-xl font-semibold text-foreground">Contas a pagar</h1>
      <PayablesPanel initialPayables={payables} accounts={accounts} />
    </div>
  );
}
