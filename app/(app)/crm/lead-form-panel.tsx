"use client";

import { useEffect, useState } from "react";
import { getLeadContactInfoAction, listLeadFormSessionsAction, type LeadContactInfo, type LeadFormSession } from "@/lib/public-forms/lead-sessions";
import { setAttendanceAction, setContactBlockAction } from "@/lib/public-forms/manager";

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
  const [info, setInfo] = useState<LeadContactInfo | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => {
    void listLeadFormSessionsAction(leadId).then((r) => setSessions(r.sessions ?? []));
    void getLeadContactInfoAction(leadId).then((r) => setInfo(r.info ?? null));
  };
  useEffect(load, [leadId]);

  if (!sessions || !info) return null;
  const blockContact = (blocked: boolean) => {
    const reason = blocked ? (prompt("Motivo do bloqueio de contatos futuros (opcional):") ?? "") : "";
    void setContactBlockAction(leadId, blocked, reason).then((r) => { setMsg(r.status === "success" ? null : (r.message ?? "Erro")); load(); });
  };
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="mb-3 rounded-md border border-border p-3 text-xs">
        <p className="font-medium text-neutral-900">Preferências de contato</p>
        <p className="mt-1">{info.blockedAt ? `Contatos futuros BLOQUEADOS em ${new Date(info.blockedAt).toLocaleDateString("pt-BR")}${info.blockReason ? ` — ${info.blockReason}` : ""}` : "Sem bloqueio registrado."}</p>
        <button className="mt-1 underline" onClick={() => blockContact(!info.blockedAt)}>{info.blockedAt ? "Remover bloqueio" : "Impedir contatos futuros"}</button>
        {msg && <span className="ml-2 text-danger">{msg}</span>}
      </div>
      {info.appointments.length > 0 && (
        <div className="mb-3 rounded-md border border-border p-3 text-xs">
          <p className="font-medium text-neutral-900">Reuniões</p>
          <ul className="mt-1 space-y-1">{info.appointments.map((a) => (
            <li key={a.id} className="flex items-center gap-2"><span className="mr-auto">{a.title} · {new Date(a.startsAt).toLocaleString("pt-BR")} · {a.status === "CANCELLED" ? "cancelada" : a.attendance === "ATTENDED" ? "compareceu" : a.attendance === "NO_SHOW" ? "não compareceu" : "agendada"}</span>
              {a.status === "CONFIRMED" && new Date(a.startsAt) <= new Date() && (<>
                <button className="underline" onClick={() => void setAttendanceAction(a.id, "ATTENDED").then((r) => { setMsg(r.status === "success" ? null : (r.message ?? "Erro")); load(); })}>Compareceu</button>
                <button className="underline" onClick={() => void setAttendanceAction(a.id, "NO_SHOW").then((r) => { setMsg(r.status === "success" ? null : (r.message ?? "Erro")); load(); })}>Não compareceu</button></>)}
            </li>))}</ul>
        </div>
      )}
      {sessions.length > 0 && <p className="mb-2 text-sm font-medium text-foreground-secondary">Formulário de origem</p>}
      {sessions.map((s) => (
        <div key={s.id} className="mb-3 rounded-md border border-border p-3 text-xs">
          <p className="font-medium text-neutral-900">
            {s.formName ?? "Formulário"} <span className="font-normal text-neutral-500">({s.formSlug} · versão {s.versionLabel})</span>
          </p>
          <p className="mt-1 text-neutral-500">Comunicações promocionais: {s.promotionalConsent === null ? "sem registro" : s.promotionalConsent ? "aceitas" : "não aceitas"}</p>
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
