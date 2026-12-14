"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { projectHorizons, type ProjectionEvent, type Scenario } from "@/lib/finance/projection";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (v: string) => v.split("-").reverse().join("/");
const SOURCE = { CONTRACT: "Contrato", RECURRENCE: "Recorrência", MANUAL: "Lançamento" } as const;

export function ForecastPanel({ events, balance, today }: { events: ProjectionEvent[]; balance: number; today: string }) {
  const [includeOverdue, setIncludeOverdue] = useState(false);
  const [adjustments, setAdjustments] = useState<NonNullable<Scenario["adjustments"]>>({});
  const [limit, setLimit] = useState(15);
  const [open, setOpen] = useState(false);
  const simulating = includeOverdue || Object.keys(adjustments).length > 0;
  const result = projectHorizons(events, balance, today, { includeOverdue, adjustments });
  const incoming = events.filter((e) => e.direction === "IN");

  function adjust(key: string, field: "amount" | "date", value: string) {
    setAdjustments((previous) => {
      const next = { ...previous[key], [field]: value === "" ? undefined : field === "amount" ? Number(value) : value };
      const rest = { ...previous };
      if (next.amount === undefined && next.date === undefined) delete rest[key];
      else rest[key] = next;
      return rest;
    });
  }

  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-foreground">Projeção de caixa</h2>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" checked={includeOverdue} onChange={(e) => setIncludeOverdue(e.target.checked)} />
          Hipótese: todos os vencidos a receber entram hoje
        </label>
        {simulating && (
          <>
            <span role="status" className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">SIMULAÇÃO</span>
            <Button type="button" variant="ghost" onClick={() => { setAdjustments({}); setIncludeOverdue(false); }}>
              Voltar à projeção base
            </Button>
          </>
        )}
      </div>

      <div className="mb-2 grid gap-2 sm:grid-cols-5">
        {result.horizons.map((h) => (
          <div key={h.days} className="rounded-md border border-border p-3">
            <p className="text-xs text-foreground-muted">Em {h.days} dias ({day(h.until)})</p>
            <p className={`text-base font-semibold ${h.balance < 0 ? "text-red-700" : "text-foreground"}`}>{money(h.balance)}</p>
            <p className="text-xs text-foreground-muted">+ {money(h.inflow)}</p>
            <p className="text-xs text-foreground-muted">− {money(h.outflow)}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-foreground-muted">
        Saldo de hoje {money(balance)}. Vencidos: {money(result.overdueIn)} a receber (separado da previsão) e{" "}
        {money(result.overdueOut)} a pagar (incluído como saída).
      </p>

      <Button type="button" variant="ghost" onClick={() => setOpen(!open)}>
        {open ? "Ocultar recebimentos esperados" : "Ajustar recebimentos esperados (simulação)"}
      </Button>
      {open && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-foreground-muted">
                <th className="px-3 py-2">Previsto</th>
                <th className="px-3 py-2">Origem</th>
                <th className="px-3 py-2 text-right">Valor</th>
                <th className="px-3 py-2">Valor simulado</th>
                <th className="px-3 py-2">Data simulada</th>
              </tr>
            </thead>
            <tbody>
              {incoming.slice(0, limit).map((e) => (
                <tr key={e.key} className="border-b border-border-subtle">
                  <td className="px-3 py-1 whitespace-nowrap">{day(e.date)}{e.overdue && <span className="text-red-700"> vencido</span>}</td>
                  <td className="px-3 py-1">
                    {e.label}
                    <span className="text-xs text-foreground-muted"> · {SOURCE[e.source]}{!e.generated && ", ainda não lançado"}</span>
                  </td>
                  <td className="px-3 py-1 text-right whitespace-nowrap">{money(e.amount)}</td>
                  <td className="px-3 py-1">
                    <Input aria-label={`Valor simulado de ${e.label} em ${day(e.date)}`} type="number" step="0.01" min="0" value={adjustments[e.key]?.amount ?? ""} onChange={(ev) => adjust(e.key, "amount", ev.target.value)} />
                  </td>
                  <td className="px-3 py-1">
                    <Input aria-label={`Data simulada de ${e.label} em ${day(e.date)}`} type="date" min={today} value={adjustments[e.key]?.date ?? ""} onChange={(ev) => adjust(e.key, "date", ev.target.value)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {incoming.length > limit && (
            <Button type="button" variant="ghost" onClick={() => setLimit(limit + 30)}>Mostrar mais</Button>
          )}
          <p className="px-3 py-2 text-xs text-foreground-muted">Ajustes não são salvos e não alteram lançamentos.</p>
        </div>
      )}
    </section>
  );
}
