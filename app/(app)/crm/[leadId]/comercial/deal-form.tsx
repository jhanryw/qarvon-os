"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { saveDealAction, type SaveResult } from "@/lib/commercial/actions";
import { MODULES, referenceFor, SOLUTIONS, TARGET_MARGIN, type ModuleKey, type SolutionKey } from "@/lib/commercial/catalog";
import { computeDeal, ISSUE_LABELS } from "@/lib/commercial/pricing";
import { simulate } from "@/lib/commercial/proposal";
import type { DealInput } from "@/lib/commercial/schemas";
import { brl, Field, num, pct, toNumber } from "./fields";

const GROUPS = {
  client: [["clientName", "Cliente", false], ["objective", "Objetivo (vai para o cliente)", true], ["diagnosisSummary", "Resumo do diagnóstico (vai para o cliente)", true], ["paymentMethod", "Forma de pagamento", false]],
  terms: [["months", "Prazo em meses"], ["monthlyFee", "Mensalidade regular ou preço do projeto (R$)"], ["setupFee", "Implantação (R$)"], ["discount", "Desconto da condição (R$)"], ["credit", "Crédito de Setup anterior (R$)"], ["signal", "Sinal (R$)"], ["installments", "Parcelas do contrato"], ["validityHours", "Validade (horas)"]],
  costs: [["taxRate", "Impostos (%)"], ["gatewayRate", "Taxa do gateway (%)"], ["monthlyDirectCost", "Custos diretos por mês (R$)"], ["founderHoursPerMonth", "Horas do fundador por mês"], ["hourRate", "Valor da hora (R$)"], ["setupDirectCost", "Custo da implantação (R$)"], ["targetMargin", "Margem-alvo (%)"]],
  sim: [["mediaInvestment", "Mídia por mês (R$)"], ["extraCosts", "Outros custos de aquisição (R$)"], ["cpl", "Custo por lead (R$)"], ["conversionRate", "Conversão lead → venda (%)"], ["capacitySales", "Capacidade de vendas por mês"], ["avgTicket", "Ticket médio (R$)"], ["contributionMargin", "Margem por venda (%)"]],
} as const;
const PERCENT = ["taxRate", "gatewayRate", "targetMargin", "conversionRate", "contributionMargin"];

type Form = Record<string, string>;

function initialForm(d: DealInput | undefined, clientName: string): Form {
  const out: Form = {
    clientName, objective: "", diagnosisSummary: "", paymentMethod: "", months: "6", monthlyFee: "", setupFee: "0", discount: "0", credit: "0", signal: "0",
    installments: "6", validityHours: "24", targetMargin: String(TARGET_MARGIN * 100), discountReason: "", exceptionReason: "", source: "",
  };
  if (!d) return out;
  const flat: Record<string, unknown> = { ...d, ...d.simulation };
  for (const [k, v] of Object.entries(flat)) {
    if (typeof v === "number") out[k] = String(PERCENT.includes(k) ? Math.round(v * 1e4) / 100 : v).replace(".", ",");
    else if (typeof v === "string") out[k] = v;
  }
  return out;
}

export function DealForm({ leadId, initial, clientName, niches }: { leadId: string; initial?: DealInput; clientName: string; niches: string[] }) {
  const router = useRouter();
  const [f, setF] = useState<Form>(() => initialForm(initial, clientName));
  const [solution, setSolution] = useState<SolutionKey>(initial?.solution ?? "PERFORMANCE");
  const [modules, setModules] = useState<ModuleKey[]>(initial?.modules ?? ["traffic"]);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const n = (k: string) => { const v = toNumber(f[k] ?? ""); return v === null ? null : PERCENT.includes(k) ? v / 100 : v; };
  const z = (k: string) => n(k) ?? 0;
  const deal: DealInput = {
    clientName: f.clientName, niches, solution, modules, objective: f.objective, diagnosisSummary: f.diagnosisSummary,
    months: Math.max(1, Math.trunc(z("months"))), monthlyFee: z("monthlyFee"), setupFee: z("setupFee"), discount: z("discount"),
    discountReason: f.discountReason || null, credit: z("credit"), signal: z("signal"), installments: Math.max(1, Math.trunc(z("installments"))),
    paymentMethod: f.paymentMethod, validityHours: Math.max(1, Math.trunc(z("validityHours"))), taxRate: n("taxRate"), gatewayRate: n("gatewayRate"),
    monthlyDirectCost: n("monthlyDirectCost"), founderHoursPerMonth: n("founderHoursPerMonth"), hourRate: n("hourRate"), setupDirectCost: n("setupDirectCost"),
    targetMargin: n("targetMargin") ?? TARGET_MARGIN, exceptionReason: f.exceptionReason || null,
    simulation: { mediaInvestment: n("mediaInvestment"), extraCosts: n("extraCosts"), cpl: n("cpl") || null, conversionRate: n("conversionRate"), capacitySales: n("capacitySales"), avgTicket: n("avgTicket"), contributionMargin: n("contributionMargin"), source: f.source },
  };
  const r = computeDeal(deal);
  const sim = simulate(deal, r.mrr);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await saveDealAction(leadId, deal);
      setResult(res);
      if (res.status === "success") router.refresh();
    });
  }

  const simulation = (
    <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4" aria-live="polite">
      {[["Leads esperados", num(sim.leads)], ["Vendas esperadas", num(sim.servedSales)], ["Receita projetada", brl(sim.servedRevenue)], ["Investimento total/mês", brl(sim.acquisitionCost)],
        ["Contribuição incremental", brl(sim.servedNetResult)], ["CAC total", brl(sim.cacFull)], ["ROAS de mídia", num(sim.roas)], ["Vendas para equilibrar", num(sim.breakEvenSalesWhole)]].map(([k, v]) => (
        <div key={k} className="rounded-md border border-border-subtle p-3"><dt className="text-xs text-foreground-muted">{k}</dt><dd className="text-lg font-semibold tabular-nums">{v}</dd></div>
      ))}
    </dl>
  );

  if (presenting) {
    return (
      <div className="space-y-4 rounded-lg border border-border bg-surface p-6">
        <h3 className="text-xl font-semibold">{f.clientName}: cenário de aquisição</h3>
        {simulation}
        {sim.overCapacity && <p className="text-sm text-warning">A demanda projetada passa da capacidade informada; os valores consideram o limite.</p>}
        <p className="text-sm text-foreground-secondary">Projeção a partir das premissas informadas, não é garantia de resultado. Fonte das premissas: {f.source || "não informada"}.</p>
        <Button variant="secondary" onClick={() => setPresenting(false)}>Sair da apresentação</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <Label htmlFor="solution">Solução</Label>
          <Select id="solution" value={solution} onChange={(e) => { const s = e.target.value as SolutionKey; setSolution(s); setModules(MODULES.filter((m) => m.solution === s).slice(0, 1).map((m) => m.key)); }}>
            {Object.entries(SOLUTIONS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
          </Select>
        </div>
        {GROUPS.client.map(([k, label, area]) => <Field key={k} id={`p-${k}`} label={label} area={area} value={f[k] ?? ""} onChange={set(k)} />)}
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Escopo (referência interna: {brl(referenceFor(modules))})</legend>
        {MODULES.filter((m) => m.solution === solution).map((m) => (
          <label key={m.key} className="flex items-center gap-2 py-1 text-sm">
            <input type="checkbox" checked={modules.includes(m.key)} onChange={(e) => setModules(e.target.checked ? [...modules, m.key] : modules.filter((x) => x !== m.key))} />
            {m.name}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Premissas da simulação</legend>
        <div className="grid gap-3 md:grid-cols-4">{GROUPS.sim.map(([k, label]) => <Field key={k} id={`s-${k}`} label={label} value={f[k] ?? ""} onChange={set(k)} />)}</div>
        <div className="mt-3"><Field id="s-source" label="Fonte das premissas (informado, comprovado ou estimado)" value={f.source} onChange={set("source")} /></div>
        <div className="mt-3">{simulation}</div>
        <Button type="button" variant="secondary" className="mt-3" onClick={() => setPresenting(true)}>Modo apresentação</Button>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Condições</legend>
        <div className="grid gap-3 md:grid-cols-4">{GROUPS.terms.map(([k, label]) => <Field key={k} id={`t-${k}`} label={label} value={f[k] ?? ""} onChange={set(k)} />)}</div>
        <div className="mt-3"><Field id="t-reason" label="Contrapartida do desconto" value={f.discountReason} onChange={set("discountReason")} /></div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Custos (interno)</legend>
        <div className="grid gap-3 md:grid-cols-4">{GROUPS.costs.map(([k, label]) => <Field key={k} id={`c-${k}`} label={label} value={f[k] ?? ""} onChange={set(k)} />)}</div>
      </fieldset>
      <div className="rounded-md bg-background-subtle p-3 text-sm" aria-live="polite">
        <p><strong>Contrato: {brl(r.contractTotal)}</strong> · mensal equivalente {brl(r.mrr)} · parcelas de {brl(r.schedule[0])}</p>
        <p>Margem {pct(r.margin)} · preço mínimo {brl(r.minimumPrice)} · desconto máximo {brl(r.maxDiscount)}</p>
        {r.issues.length > 0 && <ul className="mt-1 list-disc pl-5 text-warning">{r.issues.map((i) => <li key={i}>{ISSUE_LABELS[i]}</li>)}</ul>}
      </div>
      <Field id="t-exception" label="Justificativa de exceção aprovada (libera margem ou piso)" value={f.exceptionReason} onChange={set("exceptionReason")} />
      <Button type="submit" disabled={pending || !r.canIssueProposal}>{pending ? "Salvando..." : "Gerar versão da proposta"}</Button>
      {result && <p role="status" className={result.status === "success" ? "text-sm text-success" : "text-sm text-danger"}>{result.message}</p>}
    </form>
  );
}
