import { requirePageAccess } from "@/lib/auth/require-permission";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { FormsNav } from "../forms-nav";
import { ForwardButton } from "./forward-button";

export const dynamic = "force-dynamic";
const PAGE = 50;
type Sp = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || "";
const UUID = /^[0-9a-f-]{36}$/i;
const STATUS_LABEL: Record<string, string> = { qualified: "Qualificado", disqualified: "Desqualificado", pending: "Incompleto" };

interface Row {
  id: string; form_id: string; form_version_id: string; qualification_status: string; disqualification_reason: string | null;
  contact_name: string | null; contact_whatsapp: string | null; current_step_index: number; answers: Record<string, string | null>;
  attribution_first: Record<string, string> | null; started_at: string; last_activity_at: string; lead_id: string | null;
  crm_status: string; calendar_redirect_at: string | null;
}

export default async function RespostasPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const { profile } = await requirePageAccess("forms.responses");
  const sp = await searchParams;
  const f = { form: one(sp.form), version: one(sp.version), status: one(sp.status), from: one(sp.from), to: one(sp.to), source: one(sp.source), reason: one(sp.reason), q: one(sp.q), page: Math.max(1, Number(one(sp.page)) || 1) };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
  const db = (await createClient()) as any;
  const { data: forms } = await db.from("public_forms").select("id, name, slug").order("name");
  const formList = (forms ?? []) as Array<{ id: string; name: string; slug: string }>;
  const { data: versions } = f.form && UUID.test(f.form) ? await db.from("form_catalog").select("version_id, version_number, version_label").eq("id", f.form).neq("version_label", "draft").order("version_number") : { data: [] };
  const versionList = ((versions ?? []) as Array<{ version_id: string; version_number: number; version_label: string }>).map((v) => ({ id: v.version_id, version_number: v.version_number, label: v.version_label }));
  const { data: allVersions } = await db.from("form_catalog").select("version_id, version_label");

  let q = db.from("form_sessions").select("id, form_id, form_version_id, qualification_status, disqualification_reason, contact_name, contact_whatsapp, current_step_index, answers, attribution_first, started_at, last_activity_at, lead_id, crm_status, calendar_redirect_at", { count: "exact" });
  if (UUID.test(f.form)) q = q.eq("form_id", f.form);
  if (UUID.test(f.version)) q = q.eq("form_version_id", f.version);
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.from)) q = q.gte("started_at", f.from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.to)) q = q.lt("started_at", new Date(Date.parse(f.to) + 86400000).toISOString().slice(0, 10));
  if (f.source) q = q.eq("attribution_first->>utm_source", f.source);
  if (f.reason) q = q.eq("disqualification_reason", f.reason);
  if (f.status === "anonymous") q = q.is("contact_whatsapp", null).is("contact_name", null);
  else if (f.status === "identified") q = q.not("contact_whatsapp", "is", null);
  else if (["pending", "qualified", "disqualified"].includes(f.status)) q = q.eq("qualification_status", f.status);
  if (f.q) q = q.ilike("contact_name", `%${f.q.replace(/[%,]/g, "")}%`);
  const { data, count, error } = await q.order("last_activity_at", { ascending: false }).range((f.page - 1) * PAGE, f.page * PAGE - 1);
  const rows = (data ?? []) as Row[];
  // Agendamento nativo: reunião (se houver) e se o visitante chegou a ser encaminhado à agenda
  const sessionIds = rows.map((r) => r.id);
  const [{ data: bookingRows }, { data: linkRows }] = sessionIds.length
    ? await Promise.all([
        db.from("public_bookings").select("form_session_id, status, sync_status, reschedule_count, appointments(starts_at)").in("form_session_id", sessionIds).order("created_at", { ascending: false }),
        db.from("booking_session_links").select("form_session_id, first_opened_at").in("form_session_id", sessionIds),
      ])
    : [{ data: [] }, { data: [] }];
  const bookingBySession = new Map<string, { status: string; sync_status: string; reschedule_count: number; appointments: { starts_at: string } | null }>();
  for (const b of (bookingRows ?? []) as Array<{ form_session_id: string; status: string; sync_status: string; reschedule_count: number; appointments: { starts_at: string } | null }>) if (!bookingBySession.has(b.form_session_id)) bookingBySession.set(b.form_session_id, b);
  const linked = new Map(((linkRows ?? []) as Array<{ form_session_id: string; first_opened_at: string | null }>).map((l) => [l.form_session_id, l.first_opened_at]));
  const bookingLabel = (id: string, qualified: boolean): string => {
    const b = bookingBySession.get(id);
    if (b) return b.status === "CANCELLED" ? "Cancelado" : b.reschedule_count > 0 ? "Reagendado" : "Reunião confirmada";
    if (linked.has(id)) return linked.get(id) ? "Abriu a agenda, não agendou" : "Encaminhado, não abriu a agenda";
    return qualified ? "Não agendou" : "—";
  };
  const formName = new Map(formList.map((x) => [x.id, x.name]));
  const verLabel = new Map(((allVersions ?? []) as Array<{ version_id: string; version_label: string }>).map((v) => [v.version_id, v.version_label]));
  const canManage = can(profile.role, "forms.manage");
  const qs = (over: Record<string, string>) => new URLSearchParams(Object.entries({ ...f, page: "", ...over }).filter(([, v]) => v !== "" && v !== undefined).map(([k, v]) => [k, String(v)])).toString();

  return (
    <div>
      <FormsNav active="respostas" canManage={canManage} />
      <form className="mb-4 grid grid-cols-2 gap-2 text-sm md:grid-cols-4 lg:grid-cols-8" method="get">
        <select name="form" defaultValue={f.form} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Formulário/nicho</option>{formList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select name="version" defaultValue={f.version} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Versão</option>{versionList.map((v) => <option key={v.id} value={v.id}>v{v.version_number} ({v.label})</option>)}</select>
        <select name="status" defaultValue={f.status} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Todos os status</option><option value="anonymous">Anônimos</option><option value="identified">Identificados</option><option value="pending">Incompletos</option><option value="qualified">Qualificados</option><option value="disqualified">Desqualificados</option></select>
        <input type="date" name="from" defaultValue={f.from} className="rounded-md border border-border bg-surface px-2 py-1" aria-label="De" />
        <input type="date" name="to" defaultValue={f.to} className="rounded-md border border-border bg-surface px-2 py-1" aria-label="Até" />
        <input name="source" defaultValue={f.source} placeholder="utm_source" className="rounded-md border border-border bg-surface px-2 py-1" />
        <input name="reason" defaultValue={f.reason} placeholder="motivo desqualif." className="rounded-md border border-border bg-surface px-2 py-1" />
        <input name="q" defaultValue={f.q} placeholder="nome" className="rounded-md border border-border bg-surface px-2 py-1" />
        <button className="rounded-md border border-border px-3 py-1">Filtrar</button>
      </form>
      {error && <p className="text-sm text-danger">Não foi possível carregar as respostas.</p>}
      <div className="overflow-x-auto">
<table className="w-full text-sm">
        <thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-2">Contato</th><th>Formulário</th><th>Situação</th><th>Etapa</th><th>Origem</th><th>CRM</th><th>Agendamento</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => {
            const identified = !!r.contact_whatsapp;
            return (
              <tr key={r.id} className="border-b border-border align-top">
                <td className="py-2"><div className="font-medium">{r.contact_name ?? "Visitante anônimo"}</div><div className="text-xs text-foreground-secondary">{r.contact_whatsapp ?? ""}{r.answers?.email ? ` · ${r.answers.email}` : ""}</div><div className="text-xs text-foreground-secondary">{new Date(r.last_activity_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</div>
                  <details className="text-xs"><summary className="cursor-pointer text-foreground-secondary">respostas</summary><dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2">{Object.entries(r.answers ?? {}).filter(([k, v]) => v && !["name", "whatsapp_e164"].includes(k)).map(([k, v]) => <div key={k} className="contents"><dt className="text-foreground-secondary">{k}</dt><dd>{String(v)}</dd></div>)}</dl></details></td>
                <td>{formName.get(r.form_id) ?? "—"} <span className="text-xs text-foreground-secondary">{verLabel.get(r.form_version_id)}</span></td>
                <td>{STATUS_LABEL[r.qualification_status]}{r.disqualification_reason ? ` — ${r.disqualification_reason}` : ""}<div className="text-xs text-foreground-secondary">{identified ? "identificado" : "anônimo"}{r.calendar_redirect_at ? " · clicou em agendar" : ""}</div></td>
                <td>{r.current_step_index}</td>
                <td className="text-xs">{["utm_source", "utm_campaign", "utm_content"].map((k) => r.attribution_first?.[k]).filter(Boolean).join(" / ") || "—"}</td>
                <td className="text-xs">{r.lead_id ? <a className="underline" href={`/crm?search=${encodeURIComponent(r.contact_name ?? "")}`}>No CRM</a> : r.crm_status === "NONE" ? "—" : r.crm_status}</td>
                <td className="text-xs">{bookingLabel(r.id, r.qualification_status === "qualified")}{bookingBySession.get(r.id)?.appointments && <div className="text-foreground-secondary">{new Date(bookingBySession.get(r.id)!.appointments!.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</div>}{bookingBySession.get(r.id) && bookingBySession.get(r.id)!.sync_status !== "SYNCED" && bookingBySession.get(r.id)!.status === "CONFIRMED" && <div className="text-amber-700">convite pendente</div>}</td>
                <td className="text-xs">{identified && !r.lead_id && <ForwardButton sessionId={r.id} />}</td>
              </tr>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={8} className="py-6 text-foreground-secondary">Nenhuma resposta para os filtros.</td></tr>}
        </tbody>
      </table>
</div>
      <div className="mt-3 flex items-center gap-3 text-xs text-foreground-secondary">
        <span>{count ?? 0} registro(s)</span>
        {f.page > 1 && <a className="underline" href={`?${qs({ page: String(f.page - 1) })}`}>Anterior</a>}
        {(count ?? 0) > f.page * PAGE && <a className="underline" href={`?${qs({ page: String(f.page + 1) })}`}>Próxima</a>}
      </div>
    </div>
  );
}
