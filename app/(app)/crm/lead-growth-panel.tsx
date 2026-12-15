"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { brl } from "@/lib/growth/format";
import { listLeadCalcSessionsAction, listLeadSimulationsAction, type LeadCalcSession } from "@/lib/growth/lead-actions";
import type { LeadSimulationSummary } from "@/lib/growth/queries";

// Simulações da Growth Calculator vinculadas ao lead (somente leitura; sem efeito sobre etapa ou qualificação).
export function LeadGrowthPanel({ leadId }: { leadId: string }) {
  const [items, setItems] = useState<LeadSimulationSummary[] | null>(null);
  const [calc, setCalc] = useState<LeadCalcSession[]>([]);
  useEffect(() => {
    let alive = true;
    void listLeadSimulationsAction(leadId).then((r) => alive && setItems(r.items ?? []));
    void listLeadCalcSessionsAction(leadId).then((r) => alive && setCalc(r.items ?? []));
    return () => { alive = false; };
  }, [leadId]);
  if (!items || (items.length === 0 && calc.length === 0)) return null;
  const last = items[0];
  return (
    <div className="mt-4 border-t border-border pt-4 text-xs">
      <p className="mb-2 text-sm font-medium text-foreground-secondary">Diagnósticos de crescimento</p>
      {calc.length > 0 && <div className="mb-2 rounded-md border border-border p-3"><p className="font-medium">Calculadora pública</p>
        {calc.map((c) => <p key={c.id}>{new Date(c.startedAt).toLocaleDateString("pt-BR")} · {c.niche ?? "—"}{c.company ? ` · ${c.company}` : ""} · {c.mode === "TARGET" ? "meta" : "investimento"} · mídia (Base) {brl(c.investment)} · contratado (Base) {brl(c.contracted)} · CRM: {c.crmStatus} · promoção: {c.promotional === null ? "sem registro" : c.promotional ? "aceita" : "não aceita"}{c.scheduleClicked ? " · clicou em agendar" : ""}</p>)}</div>}
      {last && <div className="rounded-md border border-border p-3">
        <p className="font-medium">Última: <Link className="underline" href={`/growth?sim=${last.id}`}>{last.name}</Link> · rev. {last.revision} · {new Date(last.updatedAt).toLocaleDateString("pt-BR")}</p>
        <p>Meta informada: {last.mode === "TARGET" ? brl(last.target) : "não aplicável (modo investimento)"} · Investimento (Base): {brl(last.investment)} · Contratado (Base): {brl(last.contracted)}</p>
      </div>}
      {items.length > 1 && <ul className="mt-2 space-y-1">{items.slice(1).map((s) => <li key={s.id}><Link className="underline" href={`/growth?sim=${s.id}`}>{s.name}</Link> · rev. {s.revision}{s.archived ? " (arquivada)" : ""} · {new Date(s.updatedAt).toLocaleDateString("pt-BR")}</li>)}</ul>}
    </div>
  );
}
