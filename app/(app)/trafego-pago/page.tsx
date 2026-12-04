import { Card } from "@/components/ui/card";
import { listAdAccounts, listBudgetPeriods } from "@/lib/meta-marketing/queries";
import { AppError } from "@/lib/errors";
import { TrafegoPagoDashboardView } from "@/app/(app)/trafego-pago/dashboard-view";
import type { AdAccount, BudgetPeriod } from "@/lib/meta-marketing/types";

// Dashboard consolidado (docs/specs/03-meta-marketing.md §6) — fundação
// só leitura: sem sincronização real nesta sessão, por isso tende a
// aparecer vazio até existir uma conta Meta sincronizada. Investimento
// realizado por período ainda não é exibido aqui: exigiria juntar
// budget_period_accounts + ad_metrics_daily, o que não vale a pena
// construir sem nenhum dado real para validar (CLAUDE.md §17) — a função
// pura de cálculo (computeBudgetSummary, lib/meta-marketing/budget.ts) já
// existe e está testada, pendência registrada em docs/PROGRESS.md.
export default async function TrafegoPagoPage() {
  let adAccounts: AdAccount[] | null = null;
  let budgetPeriods: BudgetPeriod[] | null = null;
  try {
    [adAccounts, budgetPeriods] = await Promise.all([
      listAdAccounts(),
      listBudgetPeriods({ status: "ACTIVE" }),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Tráfego pago</h1>
        <p className="text-sm text-foreground-secondary">
          Espelho só leitura da Meta Marketing API — gestão de campanhas
          continua no Meta Ads Manager.
        </p>
      </div>

      {adAccounts === null || budgetPeriods === null ? (
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar os dados de tráfego pago agora. Tente
            novamente em instantes.
          </p>
        </Card>
      ) : (
        <TrafegoPagoDashboardView
          adAccounts={adAccounts}
          budgetPeriods={budgetPeriods}
        />
      )}
    </div>
  );
}
