import { Card } from "@/components/ui/card";
import type { AdAccount, BudgetPeriod } from "@/lib/meta-marketing/types";

const STATUS_LABEL: Record<BudgetPeriod["status"], string> = {
  ACTIVE: "Ativo",
  CLOSED: "Encerrado",
};

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
  });
}

function formatCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
}

export interface TrafegoPagoDashboardViewProps {
  adAccounts: AdAccount[];
  budgetPeriods: BudgetPeriod[];
}

// Parte só apresentacional do dashboard (docs/specs/03-meta-marketing.md
// §6), separada de page.tsx para poder ser verificada visualmente com
// dados fake (sem getTenantContext/Supabase) — mesmo padrão de
// ClientsTable/ClientFormFields na Etapa C.
export function TrafegoPagoDashboardView({
  adAccounts,
  budgetPeriods,
}: TrafegoPagoDashboardViewProps) {
  return (
    <>
      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Contas de anúncio
        </h2>
        {adAccounts.length === 0 ? (
          <Card>
            <p className="text-sm text-foreground-secondary">
              Nenhuma conta de anúncio sincronizada ainda.
            </p>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-hover text-xs uppercase tracking-wide text-foreground-muted">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Conta</th>
                  <th className="px-4 py-2 text-left font-medium">Moeda</th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                  <th className="px-4 py-2 text-left font-medium">
                    Última sincronização
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {adAccounts.map((account) => (
                  <tr key={account.id}>
                    <td className="px-4 py-2 text-foreground">{account.name}</td>
                    <td className="px-4 py-2 text-foreground-secondary">
                      {account.currency}
                    </td>
                    <td className="px-4 py-2 text-foreground-secondary">
                      {account.status}
                    </td>
                    <td className="px-4 py-2 text-foreground-secondary">
                      {account.last_synced_at
                        ? new Date(account.last_synced_at).toLocaleString("pt-BR")
                        : "Nunca"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Verbas ativas
        </h2>
        {budgetPeriods.length === 0 ? (
          <Card>
            <p className="text-sm text-foreground-secondary">
              Nenhum período de verba ativo.
            </p>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-hover text-xs uppercase tracking-wide text-foreground-muted">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Período</th>
                  <th className="px-4 py-2 text-left font-medium">
                    Verba planejada
                  </th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {budgetPeriods.map((period) => (
                  <tr key={period.id}>
                    <td className="px-4 py-2 text-foreground">
                      {formatDate(period.starts_at)} – {formatDate(period.ends_at)}
                    </td>
                    <td className="px-4 py-2 text-foreground-secondary">
                      {formatCurrency(
                        period.planned_amount + period.extra_adjustments,
                        "BRL",
                      )}
                    </td>
                    <td className="px-4 py-2 text-foreground-secondary">
                      {STATUS_LABEL[period.status]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
