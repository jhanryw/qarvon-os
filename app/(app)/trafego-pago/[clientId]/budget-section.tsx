"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addBudgetPeriodAdjustmentAction,
  closeBudgetPeriodAction,
  createBudgetPeriodAction,
} from "@/app/(app)/trafego-pago/[clientId]/actions";
import { formatBRCurrency, formatBRNumber, formatBRPercent } from "@/lib/meta-marketing/reports";
import type { BudgetSummary } from "@/lib/meta-marketing/budget";
import type { BudgetPeriod } from "@/lib/meta-marketing/types";

interface BudgetSummaryEntry {
  period: BudgetPeriod;
  summary: BudgetSummary;
  accountIds: string[];
}

interface BudgetSectionProps {
  clientId: string;
  adAccounts: { id: string; name: string; currency: string }[];
  budgetSummaries: BudgetSummaryEntry[];
  closedPeriods: BudgetPeriod[];
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

// CRUD de períodos de verba (docs/specs/03-meta-marketing.md §5) — todas
// as mutações passam pelas RPCs transacionais já validadas em
// lib/meta-marketing/mutations.ts (overlap check, encerramento, aporte).
export function BudgetSection({ clientId, adAccounts, budgetSummaries, closedPeriods }: BudgetSectionProps) {
  const router = useRouter();
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [adjustmentByPeriod, setAdjustmentByPeriod] = useState<Record<string, string>>({});

  function toggleAccount(accountId: string) {
    setSelectedAccountIds((current) =>
      current.includes(accountId) ? current.filter((id) => id !== accountId) : [...current, accountId],
    );
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const startsAt = String(formData.get("startsAt") ?? "");
    const endsAt = String(formData.get("endsAt") ?? "");
    const plannedAmount = Number(formData.get("plannedAmount") ?? 0);

    setMessage(null);
    startTransition(async () => {
      const result = await createBudgetPeriodAction({
        clientId,
        adAccountIds: selectedAccountIds,
        startsAt,
        endsAt,
        plannedAmount,
      });
      if (result.success) {
        setMessage({ kind: "success", text: "Período de verba criado." });
        setShowCreateForm(false);
        setSelectedAccountIds([]);
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao criar período." });
      }
    });
  }

  function handleClose(budgetPeriodId: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await closeBudgetPeriodAction({ budgetPeriodId });
      setMessage(
        result.success
          ? { kind: "success", text: "Período encerrado." }
          : { kind: "error", text: result.message ?? "Falha ao encerrar período." },
      );
      router.refresh();
    });
  }

  function handleAddAdjustment(budgetPeriodId: string) {
    const amount = Number(adjustmentByPeriod[budgetPeriodId] ?? 0);
    if (!amount) {
      setMessage({ kind: "error", text: "Informe um valor de aporte diferente de zero." });
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await addBudgetPeriodAdjustmentAction({ budgetPeriodId, amount });
      if (result.success) {
        setMessage({ kind: "success", text: "Aporte registrado." });
        setAdjustmentByPeriod((current) => ({ ...current, [budgetPeriodId]: "" }));
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao registrar aporte." });
      }
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Controle de verba</h2>
        {adAccounts.length > 0 && (
          <Button type="button" variant="secondary" onClick={() => setShowCreateForm((current) => !current)}>
            {showCreateForm ? "Cancelar" : "Novo período"}
          </Button>
        )}
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={`mb-4 rounded-md px-3 py-2 text-sm ${
            message.kind === "error" ? "bg-danger-subtle text-danger" : "bg-success-subtle text-success"
          }`}
        >
          {message.text}
        </p>
      )}

      {showCreateForm && (
        <form onSubmit={handleCreate} className="mb-6 space-y-3 rounded-md border border-border-subtle p-3">
          <div>
            <Label>Contas de anúncio cobertas por este período</Label>
            <p className="mb-1 text-xs text-foreground-muted">
              Todas as contas selecionadas precisam ter a mesma moeda.
            </p>
            <div className="flex flex-wrap gap-3">
              {adAccounts.map((account) => (
                <label key={account.id} className="flex items-center gap-1.5 text-sm text-foreground-secondary">
                  <input
                    type="checkbox"
                    checked={selectedAccountIds.includes(account.id)}
                    onChange={() => toggleAccount(account.id)}
                  />
                  {account.name} ({account.currency})
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <div>
              <Label htmlFor="budget-starts-at">Início</Label>
              <Input id="budget-starts-at" name="startsAt" type="date" required />
            </div>
            <div>
              <Label htmlFor="budget-ends-at">Fim</Label>
              <Input id="budget-ends-at" name="endsAt" type="date" required />
            </div>
            <div>
              <Label htmlFor="budget-planned-amount">Verba planejada</Label>
              <Input id="budget-planned-amount" name="plannedAmount" type="number" min="0" step="0.01" required />
            </div>
          </div>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Criando..." : "Criar período"}
          </Button>
        </form>
      )}

      {budgetSummaries.length === 0 ? (
        <p className="text-sm text-foreground-secondary">Nenhum período de verba ativo.</p>
      ) : (
        <div className="space-y-4">
          {budgetSummaries.map(({ period, summary }) => (
            <div key={period.id} className="rounded-md border border-border-subtle p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-foreground">
                  {formatDate(period.starts_at)} – {formatDate(period.ends_at)}
                </p>
                <Button type="button" variant="ghost" onClick={() => handleClose(period.id)} disabled={isPending}>
                  Encerrar período
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <p>
                  <span className="text-foreground-muted">Verba total: </span>
                  {formatBRCurrency(summary.totalBudget, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">Consumido: </span>
                  {formatBRCurrency(summary.consumedInvestment, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">Saldo: </span>
                  {formatBRCurrency(summary.remainingBudget, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">% consumido: </span>
                  {summary.percentConsumed === null ? "—" : formatBRPercent(summary.percentConsumed * 100)}
                </p>
                <p>
                  <span className="text-foreground-muted">Média diária: </span>
                  {summary.dailyAverageSpend === null ? "—" : formatBRCurrency(summary.dailyAverageSpend, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">Projeção total: </span>
                  {summary.projectedTotalSpend === null ? "—" : formatBRCurrency(summary.projectedTotalSpend, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">Verba diária restante: </span>
                  {summary.dailyRemainingBudget === null ? "—" : formatBRCurrency(summary.dailyRemainingBudget, period.currency)}
                </p>
                <p>
                  <span className="text-foreground-muted">Dias: </span>
                  {formatBRNumber(summary.daysElapsed)} de {formatBRNumber(summary.daysTotal)}
                </p>
              </div>
              <div className="mt-3 flex items-end gap-2">
                <div>
                  <Label htmlFor={`adjustment-${period.id}`}>Aporte extra</Label>
                  <Input
                    id={`adjustment-${period.id}`}
                    type="number"
                    step="0.01"
                    value={adjustmentByPeriod[period.id] ?? ""}
                    onChange={(event) =>
                      setAdjustmentByPeriod((current) => ({ ...current, [period.id]: event.target.value }))
                    }
                    className="w-32"
                  />
                </div>
                <Button type="button" variant="secondary" onClick={() => handleAddAdjustment(period.id)} disabled={isPending}>
                  Registrar aporte
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {closedPeriods.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-semibold text-foreground">Períodos encerrados</h3>
          <div className="overflow-hidden rounded-md border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
                  <th className="px-3 py-2">Período</th>
                  <th className="px-3 py-2">Verba total</th>
                </tr>
              </thead>
              <tbody>
                {closedPeriods.map((period) => (
                  <tr key={period.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-3 py-2 text-foreground-secondary">
                      {formatDate(period.starts_at)} – {formatDate(period.ends_at)}
                    </td>
                    <td className="px-3 py-2 text-foreground-secondary">
                      {formatBRCurrency(period.planned_amount + period.extra_adjustments, period.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
