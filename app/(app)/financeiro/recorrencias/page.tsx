import Link from "next/link";
import { listRecurringExpenseTemplates, listFinancialCategories, listCostCenters } from "@/lib/finance/queries";
import { RecurringExpensesPanel } from "./recurring-expenses-panel";

export default async function RecurringExpensesPage() {
  const [templates, categories, costCenters] = await Promise.all([
    listRecurringExpenseTemplates(),
    listFinancialCategories({ kind: "EXPENSE" }),
    listCostCenters(),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-2 text-xl font-semibold text-foreground">Despesas recorrentes</h1>
      <p className="mb-6 text-sm text-foreground-muted">
        Aluguel, assinaturas e outras despesas fixas não ligadas a um contrato de cliente. O botão &quot;Gerar
        contas do mês&quot; (em /financeiro) cria a conta a pagar da competência atual, sem duplicar.
      </p>
      <RecurringExpensesPanel initialTemplates={templates} categories={categories} costCenters={costCenters} />
    </div>
  );
}
