import Link from "next/link";
import { Card } from "@/components/ui/card";
import { formatBRCurrency, formatBRNumber, percentChange } from "@/lib/meta-marketing/reports";
import {
  conversationCoverageText,
  type ConversationComparison,
  type ConversationConsolidation,
} from "@/lib/meta-marketing/conversations";
import type { BudgetSummary } from "@/lib/meta-marketing/budget";
import type { AdAccount, AggregatedMetrics, BudgetPeriod } from "@/lib/meta-marketing/types";

export interface OrgBudgetSummaryEntry {
  period: BudgetPeriod;
  summary: BudgetSummary;
  clientName: string;
}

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

export interface ConversationsByCurrency {
  currency: string;
  current: ConversationConsolidation;
  previous: ConversationConsolidation;
  comparison: ConversationComparison;
}

export interface TrafegoPagoDashboardViewProps {
  // null = falha ao carregar (indisponível, não zero).
  conversationsByCurrency: ConversationsByCurrency[] | null;
  linkedAccounts: AdAccount[];
  unlinkedAccounts: AdAccount[];
  budgetPeriods: BudgetPeriod[];
  budgetSummaries: OrgBudgetSummaryEntry[];
  accountMetrics: Map<string, AggregatedMetrics>;
  previousAccountMetrics: Map<string, AggregatedMetrics>;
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
  budgetSummaries,
  accountMetrics,
  previousAccountMetrics,
  clientNameByAccountId,
  conversationsByCurrency,
}: TrafegoPagoDashboardViewProps) {
  // Investimento consumido nunca é somado entre moedas diferentes
  // (CLAUDE.md §8) — agrupa por moeda em vez de um único total. Leads e
  // compras são contagens, não valores monetários: somar entre contas de
  // moedas diferentes é seguro.
  const spendByCurrency = new Map<string, number>();
  const previousSpendByCurrency = new Map<string, number>();
  let totalLeads = 0;
  let previousTotalLeads = 0;
  let totalPurchases = 0;
  for (const account of adAccounts) {
    const metrics = accountMetrics.get(account.id) ?? EMPTY_METRICS;
    const previousMetrics = previousAccountMetrics.get(account.id) ?? EMPTY_METRICS;
    spendByCurrency.set(account.currency, (spendByCurrency.get(account.currency) ?? 0) + metrics.spend);
    previousSpendByCurrency.set(
      account.currency,
      (previousSpendByCurrency.get(account.currency) ?? 0) + previousMetrics.spend,
    );
    totalLeads += metrics.leads ?? 0;
    previousTotalLeads += previousMetrics.leads ?? 0;
    totalPurchases += metrics.purchases ?? 0;
  }
  const leadsChange = percentChange(totalLeads, previousTotalLeads);

  return (
    <>
      {adAccounts.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Indicadores consolidados (últimos 28 dias, vs. período anterior)
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...spendByCurrency.entries()].map(([currency, spend]) => {
              const change = percentChange(spend, previousSpendByCurrency.get(currency) ?? null);
              return (
                <div key={currency} className="rounded-md border border-border-subtle p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">
                    Investimento ({currency})
                  </p>
                  <p className="mt-1 text-lg font-semibold text-foreground">{formatBRCurrency(spend, currency)}</p>
                  {change !== null && (
                    <p className={`text-xs ${change >= 0 ? "text-success" : "text-danger"}`}>
                      {change >= 0 ? "+" : ""}
                      {formatBRNumber(Math.round(change * 10) / 10)}%
                    </p>
                  )}
                </div>
              );
            })}
            <div className="rounded-md border border-border-subtle p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">Leads</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{formatBRNumber(totalLeads)}</p>
              {leadsChange !== null && (
                <p className={`text-xs ${leadsChange >= 0 ? "text-success" : "text-danger"}`}>
                  {leadsChange >= 0 ? "+" : ""}
                  {formatBRNumber(Math.round(leadsChange * 10) / 10)}%
                </p>
              )}
            </div>
            <div className="rounded-md border border-border-subtle p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">Compras</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{formatBRNumber(totalPurchases)}</p>
            </div>
          </div>

          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-foreground-muted">
            Conversas iniciadas (conjuntos com meta de conversas)
          </h3>
          {conversationsByCurrency === null ? (
            <p className="text-xs text-foreground-secondary">Conversas indisponíveis no momento.</p>
          ) : conversationsByCurrency.length === 0 || conversationsByCurrency.every((c) => c.current.eligibleCount === 0) ? (
            <p className="text-xs text-foreground-secondary">
              Nenhum conjunto com meta de conversas identificado no período (a classificação é atualizada na
              sincronização das contas).
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {conversationsByCurrency
                .filter((c) => c.current.eligibleCount > 0)
                .map(({ currency, current, comparison }) => {
                  const fmt = (value: number) => formatBRCurrency(value, currency);
                  const coverage = conversationCoverageText(current, fmt);
                  const costGood = comparison.costChange !== null && comparison.costChange <= 0;
                  const convGood = comparison.conversationsChange !== null && comparison.conversationsChange >= 0;
                  return (
                    <div key={currency} className="rounded-md border border-border-subtle p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">
                        Conversas e custo por conversa ({currency})
                      </p>
                      <p className="mt-1 text-lg font-semibold text-foreground">
                        {current.withDataCount > 0 ? formatBRNumber(current.results) : "—"}{" "}
                        <span className="text-sm font-normal text-foreground-secondary">
                          · {current.costPerResult === null ? "—" : fmt(current.costPerResult)} por conversa
                        </span>
                      </p>
                      {comparison.conversationsChange !== null && (
                        <p className={`text-xs ${convGood ? "text-success" : "text-danger"}`}>
                          Conversas {comparison.conversationsChange >= 0 ? "+" : ""}
                          {formatBRNumber(Math.round(comparison.conversationsChange * 10) / 10)}%
                        </p>
                      )}
                      {comparison.costChange !== null && (
                        <p className={`text-xs ${costGood ? "text-success" : "text-danger"}`}>
                          Custo por conversa {comparison.costChange >= 0 ? "+" : ""}
                          {formatBRNumber(Math.round(comparison.costChange * 10) / 10)}%
                        </p>
                      )}
                      {[coverage, ...comparison.notes].filter(Boolean).map((note) => (
                        <p key={note} className="text-xs text-foreground-muted">
                          {note}
                        </p>
                      ))}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {budgetSummaries.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">Controle de verba</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {budgetSummaries.map(({ period, summary, clientName }) => (
              <div key={period.id} className="rounded-md border border-border-subtle p-3">
                <p className="text-sm font-medium text-foreground">{clientName}</p>
                <p className="text-xs text-foreground-muted">
                  {formatDate(period.starts_at)} – {formatDate(period.ends_at)}
                </p>
                <p className="mt-2 text-sm text-foreground-secondary">
                  {formatBRCurrency(summary.consumedInvestment, "BRL")} de {formatBRCurrency(summary.totalBudget, "BRL")}
                  {summary.percentConsumed !== null && (
                    <span className={summary.percentConsumed > 1 ? "text-danger" : "text-foreground-muted"}>
                      {" "}
                      ({formatBRNumber(Math.round(summary.percentConsumed * 1000) / 10)}%)
                    </span>
                  )}
                </p>
              </div>
            ))}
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
