"use client";

import { defaultPreset, MANAGEMENT_START, periodFromPreset, type DashboardPreset } from "@/lib/utils/periods";
import { useOrgToday } from "@/components/layout/org-timezone";
import { useEffect, useState } from "react";
import Link from "next/link";
import { PortfolioPanel } from "@/components/finance/portfolio-panel";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getManagerialDashboardAction, type ManagerialDashboardResult } from "@/lib/dashboard-gerencial/actions";

type PeriodPreset = DashboardPreset;

function formatMoney(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatNumber(value: number): string {
  return value.toLocaleString("pt-BR");
}

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

// Dashboard gerencial (Fase 8) — reaproveita os dados já calculados pelos
// módulos de Financeiro, CRM, Produção, Agenda e Contratos
// (lib/dashboard-gerencial/queries.ts), sem consulta paralela própria.
// Indicadores sem fonte de dado ainda implementada (receita contratada
// futura, clientes sem alinhamento recente) aparecem com um aviso
// explícito, nunca como zero.
export function ManagerialDashboard() {
  const today = useOrgToday();
  const [preset, setPreset] = useState<PeriodPreset>(() => defaultPreset(today));
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<ManagerialDashboardResult["data"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const { from, to } = periodFromPreset(preset, today, customFrom, customTo);
    void getManagerialDashboardAction({ from, to }).then((result) => {
      if (result.status === "success") {
        setData(result.data ?? null);
        setError(null);
      } else {
        setError(result.message ?? "Falha ao carregar o dashboard.");
      }
    });
  }, [preset, today, customFrom, customTo]);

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
        {preset === "custom" && (
          <>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-md border border-neutral-200 px-2 py-1 text-sm"
            />
            <span className="text-xs text-foreground-muted">até</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-md border border-neutral-200 px-2 py-1 text-sm"
            />
          </>
        )}
      </div>

      {error && <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {!data ? (
        <p className="text-sm text-foreground-muted">Carregando...</p>
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Financeiro</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="MRR contratual" value={formatMoney(data.financial.mrr)} href="/financeiro" />
              <Kpi label="Recorrente não contratual" value={formatMoney(data.financial.nonContractMrr)} href="/financeiro/recorrencias" />
              <Kpi label="Recorrente total" value={formatMoney(data.financial.recurringTotal)} href="/financeiro" />
              <Kpi label="Recorrente recebida no período" value={formatMoney(data.financial.recurringReceived)} href="/financeiro" />
              <Kpi label="ARR" value={formatMoney(data.financial.arr)} href="/financeiro" />
              <Kpi label="Receita por competência" value={formatMoney(data.financial.competenceRevenue)} href="/financeiro" />
              <Kpi label="Receita recebida" value={formatMoney(data.financial.receivedRevenue)} href="/financeiro" />
              <Kpi label="Despesas (competência)" value={formatMoney(data.financial.competenceExpenses)} href="/financeiro" />
              <Kpi label="Resultado gerencial" value={formatMoney(data.financial.operatingResult)} href="/financeiro" />
              <Kpi
                label="Inadimplência"
                value={formatMoney(data.financial.overdueReceivables)}
                href="/financeiro/receber"
                tone={data.financial.overdueReceivables > 0 ? "warn" : "default"}
              />
              <Kpi label="Saldo das contas" value={formatMoney(data.financial.cashBalance)} href="/financeiro/contas" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-5">
              {data.financial.forecast.map((h) => (
                <Kpi
                  key={h.days}
                  label={`Caixa projetado em ${h.days} dias`}
                  value={formatMoney(h.balance)}
                  href="/financeiro/fluxo"
                  tone={h.balance < 0 ? "warn" : "default"}
                />
              ))}
            </div>
            <div className="mt-4">
              <PortfolioPanel data={data.financial.portfolio} />
            </div>
            {data.financial.dre.pendingClassificationRevenue > 0 && (
              <p role="alert" className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {formatMoney(data.financial.dre.pendingClassificationRevenue)} em receita do período está pendente de
                classificação financeira.
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <h3 className="mb-3 text-sm font-semibold text-foreground">Margem de contribuição por cliente</h3>
                {data.financial.clientProfitability.length === 0 ? (
                  <Empty message="Nenhum dado de margem de contribuição no período." />
                ) : (
                  <ul className="space-y-2 text-sm">
                    {data.financial.clientProfitability.map((row) => (
                      <li key={row.clientId} className="flex items-center justify-between">
                        <Link href={`/clientes/${row.clientId}`} className="text-foreground-secondary hover:text-accent">
                          {row.clientName}
                        </Link>
                        <span className="font-medium text-foreground">{formatMoney(row.contributionMargin)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card>
                <h3 className="mb-3 text-sm font-semibold text-foreground">Receita por categoria de serviço</h3>
                {data.financial.revenueByCategory.length === 0 ? (
                  <Empty message="Nenhuma receita classificada no período." />
                ) : (
                  <ul className="space-y-2 text-sm">
                    {data.financial.revenueByCategory.map((row) => (
                      <li key={row.categoryId} className="flex items-center justify-between">
                        <span className="text-foreground-secondary">{row.categoryName}</span>
                        <span className="font-medium text-foreground">{formatMoney(row.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Comercial</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Leads recebidos" value={formatNumber(data.commercial.leadsReceived)} href="/crm" />
              <Kpi label="Propostas no período" value={formatNumber(data.commercial.proposalsInPeriod)} href="/crm/pipeline" />
              <Kpi label="Fechamentos" value={formatNumber(data.commercial.dealsCount)} href="/crm/pipeline" />
              <Kpi label="Taxa de conversão (coorte)" value={formatPercent(data.commercial.conversionRate)} href="/crm/dashboard" />
              <Kpi
                label="Ticket médio"
                value={data.commercial.averageTicket === null ? "—" : formatMoney(data.commercial.averageTicket)}
                href="/crm/dashboard"
              />
              <Kpi
                label="Valor das oportunidades abertas"
                value={formatMoney(data.commercial.openOpportunitiesValue)}
                href="/crm/pipeline"
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Operacional</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Clientes ativos" value={formatNumber(data.operational.activeClientsCount)} href="/clientes" />
              <Kpi
                label="Tarefas atrasadas"
                value={formatNumber(data.operational.overdueTasksCount)}
                href="/producao/todas"
                tone={data.operational.overdueTasksCount > 0 ? "warn" : "default"}
              />
              <Kpi label="Entregas próximas" value={formatNumber(data.operational.upcomingDeliveriesCount)} href="/producao/calendario" />
              <Kpi label="Gravações" value={formatNumber(data.operational.upcomingRecordingsCount)} href="/producao/gravacoes" />
              <Kpi label="Reuniões" value={formatNumber(data.operational.upcomingMeetingsCount)} href="/agenda" />
              <Kpi
                label="Contratos próximos do vencimento"
                value={formatNumber(data.operational.contractsNeedingAttention.length)}
                href="/contratos"
                tone={data.operational.contractsNeedingAttention.length > 0 ? "warn" : "default"}
              />
              <Kpi
                label="Alertas de tráfego pago"
                value={formatNumber(data.operational.activeTrafficAlertsCount)}
                href="/trafego-pago"
                tone={data.operational.activeTrafficAlertsCount > 0 ? "warn" : "default"}
              />
              <Kpi
                label="Clientes sem alinhamento recente"
                value={formatNumber(data.operational.clientsOverdueForFollowUp.length)}
                href="/clientes"
                tone={data.operational.clientsOverdueForFollowUp.length > 0 ? "warn" : "default"}
              />
            </div>
            {data.operational.clientsOverdueForFollowUp.length > 0 && (
              <Card className="mt-3">
                <h3 className="mb-2 text-xs font-semibold text-foreground">Clientes com acompanhamento atrasado</h3>
                <ul className="space-y-1 text-sm">
                  {data.operational.clientsOverdueForFollowUp.map((c) => (
                    <li key={c.clientId}>
                      <Link href={`/clientes/${c.clientId}`} className="text-foreground-secondary hover:text-accent">
                        {c.clientName}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  href,
  tone = "default",
}: {
  label: string;
  value: string;
  href: string;
  tone?: "default" | "warn";
}) {
  return (
    <Link href={href}>
      <Card className={`transition-colors hover:border-accent ${tone === "warn" ? "border-amber-300" : ""}`}>
        <p className="text-xl font-semibold text-foreground">{value}</p>
        <p className="truncate text-xs text-foreground-secondary">{label}</p>
      </Card>
    </Link>
  );
}

function Empty({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-dashed border-border-subtle p-4 text-sm text-foreground-muted">
      <p>{message}</p>
    </div>
  );
}
