import Link from "next/link";
import { Card } from "@/components/ui/card";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";
import type { AdAccount, AggregatedMetrics, BudgetPeriod } from "@/lib/meta-marketing/types";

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

const EMPTY_METRICS: AggregatedMetrics = {
  spend: 0,
  impressions: null,
  clicks: null,
  leads: null,
  conversationsStarted: null,
  purchases: null,
  conversionValue: null,
  addToCart: null,
};

export interface TrafegoPagoDashboardViewProps {
  linkedAccounts: AdAccount[];
  unlinkedAccounts: AdAccount[];
  budgetPeriods: BudgetPeriod[];
  accountMetrics: Map<string, AggregatedMetrics>;
  clientNameByAccountId: Map<string, string>;
}

// Parte só apresentacional do dashboard (docs/specs/03-meta-marketing.md
// §6), separada de page.tsx para poder ser verificada visualmente com
// dados fake (sem getTenantContext/Supabase) — mesmo padrão de
// ClientsTable/ClientFormFields na Etapa C.
export function TrafegoPagoDashboardView({
  linkedAccounts: adAccounts,
  unlinkedAccounts,
  budgetPeriods,
  accountMetrics,
  clientNameByAccountId,
}: TrafegoPagoDashboardViewProps) {
  // Investimento consumido nunca é somado entre moedas diferentes
  // (CLAUDE.md §8) — agrupa por moeda em vez de um único total. Leads e
  // compras são contagens, não valores monetários: somar entre contas de
  // moedas diferentes é seguro.
  const spendByCurrency = new Map<string, number>();
  let totalLeads = 0;
  let totalPurchases = 0;
  for (const account of adAccounts) {
    const metrics = accountMetrics.get(account.id) ?? EMPTY_METRICS;
    spendByCurrency.set(account.currency, (spendByCurrency.get(account.currency) ?? 0) + metrics.spend);
    totalLeads += metrics.leads ?? 0;
    totalPurchases += metrics.purchases ?? 0;
  }

  return (
    <>
      {adAccounts.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Indicadores consolidados (últimos 28 dias)
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...spendByCurrency.entries()].map(([currency, spend]) => (
              <div key={currency} className="rounded-md border border-border-subtle p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">
                  Investimento ({currency})
                </p>
                <p className="mt-1 text-lg font-semibold text-foreground">{formatBRCurrency(spend, currency)}</p>
              </div>
            ))}
            <div className="rounded-md border border-border-subtle p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">Leads</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{formatBRNumber(totalLeads)}</p>
            </div>
            <div className="rounded-md border border-border-subtle p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">Compras</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{formatBRNumber(totalPurchases)}</p>
            </div>
          </div>
        </section>
      )}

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
                  <th className="px-4 py-2 text-left font-medium">Cliente / conta</th>
                  <th className="px-4 py-2 text-left font-medium">Investimento (28d)</th>
                  <th className="px-4 py-2 text-left font-medium">Leads (28d)</th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                  <th className="px-4 py-2 text-left font-medium">
                    Última sincronização
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {adAccounts.map((account) => {
                  const metrics = accountMetrics.get(account.id) ?? EMPTY_METRICS;
                  return (
                    <tr key={account.id} className="group">
                      <td className="px-0 py-0">
                        <Link
                          href={`/trafego-pago/${account.client_id}?accountId=${account.id}`}
                          className="block px-4 py-2 text-foreground group-hover:text-accent"
                        >
                          <span className="font-medium">{clientNameByAccountId.get(account.id) ?? "Cliente"}</span>
                          <span className="block text-xs text-foreground-secondary">{account.name}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-foreground-secondary">
                        {formatBRCurrency(metrics.spend, account.currency)}
                      </td>
                      <td className="px-4 py-2 text-foreground-secondary">
                        {metrics.leads === null ? "—" : formatBRNumber(metrics.leads)}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {unlinkedAccounts.length > 0 && (
        <section>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-foreground-muted">
            Contas descobertas sem cliente vinculado ({unlinkedAccounts.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {unlinkedAccounts.map((account) => (
              <Link
                key={account.id}
                href="/configuracoes/integracoes/meta-marketing"
                className="rounded-sm bg-surface-hover px-2 py-1 text-xs text-foreground-secondary hover:bg-accent-subtle hover:text-accent"
              >
                {account.name} — vincular a um cliente
              </Link>
            ))}
          </div>
        </section>
      )}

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
