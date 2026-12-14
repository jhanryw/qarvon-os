import Link from "next/link";
import { listRecurringExpenseTemplates, listFinancialCategories, listCostCenters } from "@/lib/finance/queries";
import { RecurringExpensesPanel } from "./recurring-expenses-panel";

export default async function RecurringExpensesPage() {
  const [templates, categories, costCenters] = await Promise.all([
    listRecurringExpenseTemplates(),
    listFinancialCategories(),
    listCostCenters(),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/financeiro" className="text-xs text-foreground-muted hover:underline">
        ← Financeiro
      </Link>
      <h1 className="mt-2 mb-2 text-xl font-semibold text-foreground">Recorrências</h1>
      <p className="mb-6 text-sm text-foreground-muted">
        Receitas e despesas fixas não ligadas a um contrato. Receita recorrente é criada em &quot;Novo lançamento&quot;. O botão &quot;Gerar
        contas do mês&quot; (em /financeiro) cria o lançamento da competência atual, sem duplicar.
      </p>
      <RecurringExpensesPanel key={JSON.stringify(templates)} initialTemplates={templates} categories={categories} costCenters={costCenters} />
    </div>
  );
}
