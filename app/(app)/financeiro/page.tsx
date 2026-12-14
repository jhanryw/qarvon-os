import { FinanceDashboard } from "./finance-dashboard";

export default function FinanceiroPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-xl font-semibold text-foreground">Financeiro</h1>
      <p className="mb-6 text-sm text-foreground-muted">Visão geral, DRE gerencial e margem por cliente.</p>
      <FinanceDashboard />
    </div>
  );
}
