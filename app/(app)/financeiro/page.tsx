import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FinanceDashboard } from "./finance-dashboard";

export default function FinanceiroPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Financeiro</h1>
          <p className="text-sm text-foreground-muted">
            Fluxo de caixa, contas a receber/pagar e DRE gerencial.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/financeiro/contas">
            <Button type="button" variant="secondary">Contas e categorias</Button>
          </Link>
          <Link href="/financeiro/receber">
            <Button type="button" variant="secondary">A receber</Button>
          </Link>
          <Link href="/financeiro/pagar">
            <Button type="button" variant="secondary">A pagar</Button>
          </Link>
          <Link href="/financeiro/recorrencias">
            <Button type="button" variant="secondary">Recorrências</Button>
          </Link>
        </div>
      </div>
      <FinanceDashboard />
    </div>
  );
}
