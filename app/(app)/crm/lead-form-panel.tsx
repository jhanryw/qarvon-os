"use client";

import { useEffect, useState } from "react";
import { listLeadFormSessionsAction, type LeadFormSession } from "@/lib/public-forms/lead-sessions";

const QUALIFICATION: Record<LeadFormSession["qualification"], string> = {
  qualified: "Qualificado", disqualified: "Desqualificado", pending: "Incompleto",
};
const EVENT: Record<string, string> = {
  form_progress: "Avanço", form_qualified: "Qualificado", form_disqualified: "Desqualificado", calendar_redirect: "Clicou em agendar (não confirma reunião)",
};

// Origem do lead quando veio de um formulário público: formulário, versão,
// respostas, qualificação, UTMs e eventos relevantes.
export function LeadFormPanel({ leadId }: { leadId: string }) {
  const [sessions, setSessions] = useState<LeadFormSession[] | null>(null);
  useEffect(() => {
    let alive = true;
    void listLeadFormSessionsAction(leadId).then((r) => alive && setSessions(r.sessions ?? []));
    return () => { alive = false; };
  }, [leadId]);

  if (!sessions || sessions.length === 0) return null;
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="mb-2 text-sm font-medium text-foreground-secondary">Formulário de origem</p>
      {sessions.map((s) => (
        <div key={s.id} className="mb-3 rounded-md border border-border p-3 text-xs">
          <p className="font-medium text-neutral-900">
            {s.formName ?? "Formulário"} <span className="font-normal text-neutral-500">({s.formSlug} · versão {s.versionLabel})</span>
          </p>
          <p className="mt-1">
            {QUALIFICATION[s.qualification]}
            {s.disqualificationReason ? ` — motivo: ${s.disqualificationReason}` : ""}
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {Object.entries(s.answers).filter(([, v]) => v).map(([k, v]) => (<div key={k} className="contents"><dt className="text-neutral-500">{k}</dt><dd>{String(v)}</dd></div>))}
          </dl>
          {s.firstAttribution && (
            <p className="mt-2 text-neutral-500">
              Origem: {["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].map((k) => s.firstAttribution?.[k]).filter(Boolean).join(" / ") || "sem UTM"}
            </p>
          )}
          <ul className="mt-2 space-y-0.5 text-neutral-500">
            {s.events.filter((e) => e.applied || e.type === "calendar_redirect").map((e, i) => (
              <li key={i}>{new Date(e.at).toLocaleString("pt-BR")} — {EVENT[e.type] ?? e.type}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
