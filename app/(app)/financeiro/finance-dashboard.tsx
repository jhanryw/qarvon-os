"use client";

import { defaultPreset, MANAGEMENT_START, periodFromPreset, type DashboardPreset } from "@/lib/utils/periods";
import { useOrgToday } from "@/components/layout/org-timezone";
import { useEffect, useState } from "react";
import { summarizeRevenueByCategory } from "@/lib/finance/calculations";
import { Button } from "@/components/ui/button";
import {
  getFinanceDashboardAction,
  generateReceivablesFromActiveContractsAction,
  generatePayablesFromRecurringExpensesAction,
  type FinanceDashboardResult,
} from "@/lib/finance/actions";

type PeriodPreset = DashboardPreset;

function formatMoney(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function FinanceDashboard() {
  const today = useOrgToday();
  const [preset, setPreset] = useState<PeriodPreset>(() => defaultPreset(today));
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<FinanceDashboardResult["data"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const { from, to } = periodFromPreset(preset, today, customFrom, customTo);
    void getFinanceDashboardAction({ from, to }).then((result) => {
      if (result.status === "success") {
        setData(result.data ?? null);
        setError(null);
      } else {
        setError(result.message ?? "Falha ao carregar dashboard.");
      }
    });
  }, [preset, today, customFrom, customTo]);

  async function handleGenerate() {
    setMessage(null);
    const [receivables, payables] = await Promise.all([
      generateReceivablesFromActiveContractsAction(),
      generatePayablesFromRecurringExpensesAction(),
    ]);
    if (receivables.status === "success" && payables.status === "success") {
      setMessage(
        `Geradas ${(receivables.created ?? 0) + (payables.revenueCreated ?? 0)} conta(s) a receber e ${payables.created ?? 0} conta(s) a pagar do mês (chamadas repetidas não duplicam).`,
      );
      const { from, to } = periodFromPreset(preset, today, customFrom, customTo);
      const result = await getFinanceDashboardAction({ from, to });
      if (result.status === "success") setData(result.data ?? null);
    } else {
      setError(receivables.message ?? payables.message ?? "Falha ao gerar contas do mês.");
    }
  }

  const revenueByCategory = data ? summarizeRevenueByCategory(data.dre) : [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["today", "7", "30", "60", "90", ...(today >= MANAGEMENT_START ? ["2027"] : [])] as PeriodPreset[]).map((p) => (
          <Button key={p} type="button" variant={preset === p ? "primary" : "secondary"} onClick={() => setPreset(p)}>
            {p === "today" ? "Hoje" : p === "2027" ? "Desde 2027" : `${p} dias`}
          </Button>
        ))}
        <Button type="button" variant={preset === "custom" ? "primary" : "secondary"} onClick={() => setPreset("custom")}>
          Personalizado
        </Button>
        <label className="flex items-center gap-1 text-xs text-foreground-muted">
          DRE do mês
          <input
            type="month"
            aria-label="DRE do mês"
            onChange={(e) => {
              const [y, m] = e.target.value.split("-").map(Number);
              if (!y || !m) return;
              setCustomFrom(`${e.target.value}-01`);
              setCustomTo(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
              setPreset("custom");
            }}
            className="rounded-md border border-border px-2 py-1 text-sm"
          />
        </label>
        {preset === "custom" && (
          <>
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-md border border-border px-2 py-1 text-sm" />
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-md border border-border px-2 py-1 text-sm" />
          </>
        )}
        <Button type="button" variant="secondary" onClick={handleGenerate} className="ml-auto">
          Gerar contas do mês (contratos + recorrências)
        </Button>
      </div>

      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mb-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

      {!data ? (
        <p className="text-sm text-foreground-muted">Carregando...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Saldo de caixa (hoje)" value={formatMoney(data.cashBalance)} />
            <KpiCard label="Receita recebida (caixa)" value={formatMoney(data.receivedRevenue)} />
            <KpiCard label="Despesa paga (caixa)" value={formatMoney(data.paidExpenses)} />
            <KpiCard label="MRR (simplificado)" value={formatMoney(data.mrr)} />
            <KpiCard label="ARR (simplificado)" value={formatMoney(data.arr)} />
            <KpiCard label="Receita por competência" value={formatMoney(data.competenceRevenue)} />
            <KpiCard label="Despesa por competência" value={formatMoney(data.competenceExpenses)} />
            <KpiCard label="Receita prevista (a receber)" value={formatMoney(data.projectedReceivables)} />
            <KpiCard
              label="Receita contratada futura (período)"
              value={formatMoney(data.contractedFutureRevenue)}
            />
            <KpiCard label="Contas a receber vencidas" value={formatMoney(data.overdueReceivables)} tone="warn" />
            <KpiCard label="Contas a pagar vencidas" value={formatMoney(data.overduePayables)} tone="warn" />
          </div>

          <div className="mt-6 rounded-md border border-neutral-200 p-4">
            <h2 className="mb-3 text-sm font-semibold text-foreground">
              DRE gerencial (regime de competência, período selecionado)
            </h2>
            <div className="overflow-x-auto">
<table className="w-full text-sm">
              <tbody>
                <DreRow label="Receita Bruta" value={data.dre.grossRevenue} />
                <DreRow label="(-) Deduções" value={-data.dre.deductions} />
                <DreRow label="= Receita Líquida" value={data.dre.netRevenue} bold />
                <DreRow label="(-) Custos Diretos" value={-data.dre.directCosts} />
                <DreRow label="= Margem Bruta" value={data.dre.grossMargin} bold />
                <DreRow label="(-) Despesas Operacionais" value={-data.dre.operatingExpenses} />
                <DreRow label="= Resultado Operacional" value={data.dre.operatingResult} bold />
              </tbody>
            </table>
</div>
            <p className="mt-2 text-xs text-foreground-muted">
              Só entram nos grupos acima lançamentos com categoria financeira resolvida.
            </p>
            {data.dre.pendingClassificationExpenses > 0 && (
              <p role="alert" className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {formatMoney(data.dre.pendingClassificationExpenses)} em despesa do período está sem categoria e não
                entra na DRE acima.
              </p>
            )}
            {data.dre.pendingClassificationRevenue > 0 && (
              <p role="alert" className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {formatMoney(data.dre.pendingClassificationRevenue)} em receita do período está pendente de
                classificação financeira (sem categoria, ou contrato sem rateio salvo) — não está incluída na
                Receita Bruta acima.
              </p>
            )}
          </div>

          {revenueByCategory.length > 0 && (
            <div className="mt-6 rounded-md border border-neutral-200 p-4">
              <h2 className="mb-3 text-sm font-semibold text-foreground">Receita por categoria de serviço</h2>
              <div className="overflow-x-auto">
<table className="w-full text-sm">
                <tbody>
                  {revenueByCategory.map((row) => (
                    <tr key={row.categoryId}>
                      <td className="py-1 text-foreground-muted">{row.categoryName}</td>
                      <td className="py-1 text-right text-foreground">{formatMoney(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
</div>
            </div>
          )}

          <div className="mt-6 rounded-md border border-neutral-200 p-4">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Margem de contribuição por cliente</h2>
            {data.clientProfitability.length === 0 ? (
              <p className="text-xs text-foreground-muted">Sem dados no período.</p>
            ) : (
              <div className="overflow-x-auto">
<table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-foreground-muted">
                    <th className="pb-1">Cliente</th>
                    <th className="pb-1">Receita</th>
                    <th className="pb-1">Custos diretos</th>
                    <th className="pb-1">Margem de contribuição</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clientProfitability.map((row) => (
                    <tr key={row.clientId} className="border-t border-neutral-100">
                      <td className="py-1">
                        <a href={`/financeiro/lancamentos?clientId=${row.clientId}&from=&to=`} className="hover:underline">
                          {row.clientName}
                        </a>
                      </td>
                      <td className="py-1">{formatMoney(row.revenue)}</td>
                      <td className="py-1">{formatMoney(row.directCosts)}</td>
                      <td className="py-1 font-medium">{formatMoney(row.contributionMargin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
</div>
            )}
            <p className="mt-2 text-xs text-foreground-muted">
              Considera só custos atribuídos diretamente ao cliente (contas a pagar com cliente vinculado) — custos
              indiretos/estrutura da agência não são rateados (dado insuficiente para um rateio correto).
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className={`rounded-md border p-3 ${tone === "warn" ? "border-amber-200 bg-amber-50" : "border-neutral-200"}`}>
      <p className="text-xs text-foreground-muted">{label}</p>
      <p className="text-base font-semibold text-foreground">{value}</p>
    </div>
  );
}

function DreRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <tr className={bold ? "font-semibold" : ""}>
      <td className="py-1">{label}</td>
      <td className="py-1 text-right">{formatMoney(value)}</td>
    </tr>
  );
}
