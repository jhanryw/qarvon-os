import { requirePageAccess } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { FormsNav } from "../forms-nav";
import { defaultRange, derive, GROUPS, pct, type AcqRow, type Group } from "@/lib/public-forms/analytics";
import { getAcquiredClientsFinance, getAcquisition, getQuestionFunnel, getSchedulingFunnel, INACTIVITY_HOURS, type SchedulingFunnel } from "@/lib/public-forms/analytics-queries";

export const dynamic = "force-dynamic";
type Sp = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || "";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GROUP_LABEL: Record<Group, string> = { total: "Total", form: "Formulário", version: "Versão", macro: "Macronicho", sub: "Subnicho", specialty: "Especialidade informada", campaign: "Campanha", adset: "Conjunto (utm_term)", ad: "Anúncio/criativo (utm_content)", source: "Origem" };
const brl = (v: number | null) => (v === null ? "indisponível" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const n = (v: number | null | undefined) => (v === null || v === undefined ? "indisponível" : String(v));

function schedCards(x: SchedulingFunnel | null): Array<[string, string, string?]> {
  const na = "indisponível";
  const v = (k: keyof SchedulingFunnel) => (x ? String(x[k]) : na);
  const conv = x && x.completed > 0 ? `${Math.round((x.confirmed / x.completed) * 1000) / 10}%` : na;
  return [
    ["Encaminhados ao agendamento", v("forwarded")], ["Agendamentos iniciados (abriram a agenda)", v("opened")], ["Reuniões confirmadas (via formulário)", v("confirmed")],
    ["Abandono: não abriu a agenda", v("abandoned_before_open")], ["Abandono: abriu e não agendou", v("abandoned_after_open")],
    ["Conversão formulário → reunião", conv, x && x.completed === 0 ? "Sem formulários concluídos no recorte." : undefined],
  ];
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Sp> }) {
  await requirePageAccess("forms.manage");
  const sp = await searchParams;
  const def = defaultRange();
  const from = DATE.test(one(sp.from)) ? one(sp.from) : def.from;
  const to = DATE.test(one(sp.to)) ? one(sp.to) : def.to;
  const group = (GROUPS as readonly string[]).includes(one(sp.group)) ? (one(sp.group) as Group) : "campaign";
  const f = { from, to, form: one(sp.form), version: one(sp.version), macro: one(sp.macro), sub: one(sp.sub), source: one(sp.source), campaign: one(sp.campaign), adset: one(sp.adset), ad: one(sp.ad) };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
  const db = (await createClient()) as any;
  const [{ data: forms }, { data: versions }] = await Promise.all([
    db.from("public_forms").select("id, name, macro_niche, sub_niche").order("name"),
    db.from("public_form_versions").select("id, form_id, version_number, label, status").neq("status", "DRAFT").order("version_number"),
  ]);
  const formList = (forms ?? []) as Array<{ id: string; name: string; macro_niche: string | null; sub_niche: string | null }>;
  const versionList = ((versions ?? []) as Array<{ id: string; form_id: string; version_number: number; label: string }>).filter((v) => !f.form || v.form_id === f.form);

  let total: AcqRow | null = null, rows: AcqRow[] = [], error = false;
  try {
    [total, rows] = await Promise.all([getAcquisition(f, "total").then((r) => r[0] ?? null), getAcquisition(f, group)]);
  } catch { error = true; }
  const d = total ? derive(total) : null;
  const clients = total ? await getAcquiredClientsFinance(total.clients).catch(() => ({ received: null, ltv: null, note: "Falha ao consultar o financeiro." })) : null;
  const sched = await getSchedulingFunnel(f).catch(() => null);
  const funnel = f.version ? await getQuestionFunnel(f.version, from, to).catch(() => null) : null;
  const cards: Array<[string, string, string?]> = total && d ? [
    ["Visitas registradas", "indisponível", "O formulário só registra a partir da 1ª interação."], ["Sessões iniciadas", n(total.sessions)], ["Contatos identificados", n(total.identified)],
    ["Formulários concluídos", n(total.completed)], ["Leads incompletos", n(total.incomplete_leads)], ["Qualificados", n(total.qualified)], ["Desqualificados", n(total.disqualified)],
    ["Abandonos (>" + INACTIVITY_HOURS + "h)", n(total.abandoned)], ["Em andamento", n(total.in_progress)],
    ["Agendamentos confirmados", n(total.scheduled)], ["Reuniões realizadas", n(total.attended)], ["Não comparecimentos", n(total.no_show)], ["Propostas enviadas", n(total.proposals_sent)], ["Contratos conquistados", n(total.won)],
    ...schedCards(sched),
    ["Investimento em mídia", brl(d.spend), d.spendNote ?? undefined], ["CPL (por contato identificado)", brl(d.cpl)], ["Custo por lead qualificado", brl(d.costPerQualified)], ["Custo por reunião agendada", brl(d.costPerScheduled)],
    ["Custo por reunião realizada", brl(d.costPerAttended)], ["CAC de mídia", brl(d.cacMedia), "Gasto de mídia ÷ contratos conquistados."], ["CAC completo", "indisponível", "Custos comerciais e de equipe não são atribuídos por lead."],
    ["Ticket médio conquistado", brl(d.avgTicket), total.sold_n < total.won ? "Só negócios com valor total informado." : undefined], ["MRR adquirido", brl(d.mrr)],
    ["Receita recebida (clientes adquiridos)", brl(clients?.received ?? null), clients?.note ?? undefined], ["LTV realizado (clientes adquiridos)", brl(clients?.ltv ?? null), clients?.note ?? undefined],
  ] : [];

  return (
    <div className="space-y-6">
      <FormsNav active="analytics" canManage />
      <form method="get" className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4 lg:grid-cols-6">
        <input type="date" name="from" defaultValue={from} aria-label="De" className="rounded-md border border-border bg-surface px-2 py-1" />
        <input type="date" name="to" defaultValue={to} aria-label="Até" className="rounded-md border border-border bg-surface px-2 py-1" />
        <select name="form" defaultValue={f.form} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Formulário</option>{formList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select name="version" defaultValue={f.version} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Versão (todas)</option>{versionList.map((v) => <option key={v.id} value={v.id}>v{v.version_number} ({v.label})</option>)}</select>
        <select name="macro" defaultValue={f.macro} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Macronicho</option>{[...new Set(formList.map((x) => x.macro_niche).filter(Boolean))].map((m) => <option key={m}>{m}</option>)}</select>
        <select name="sub" defaultValue={f.sub} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Subnicho</option>{[...new Set(formList.map((x) => x.sub_niche).filter(Boolean))].map((m) => <option key={m}>{m}</option>)}</select>
        <input name="source" defaultValue={f.source} placeholder="origem (utm_source)" className="rounded-md border border-border bg-surface px-2 py-1" />
        <input name="campaign" defaultValue={f.campaign} placeholder="campanha" className="rounded-md border border-border bg-surface px-2 py-1" />
        <input name="adset" defaultValue={f.adset} placeholder="conjunto" className="rounded-md border border-border bg-surface px-2 py-1" />
        <input name="ad" defaultValue={f.ad} placeholder="anúncio/criativo" className="rounded-md border border-border bg-surface px-2 py-1" />
        <select name="group" defaultValue={group} className="rounded-md border border-border bg-surface px-2 py-1">{GROUPS.filter((g) => g !== "total").map((g) => <option key={g} value={g}>Comparar por: {GROUP_LABEL[g]}</option>)}</select>
        <button className="rounded-md border border-border px-3 py-1">Aplicar</button>
      </form>
      {error && <p className="text-sm text-danger">Não foi possível carregar a aquisição.</p>}
      {total && <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{cards.map(([label, value, note]) => (
        <div key={label} className="rounded-md border border-border p-3"><p className="text-xs text-foreground-secondary">{label}</p><p className={`text-lg font-semibold ${value === "indisponível" ? "text-foreground-muted" : ""}`}>{value}</p>{note && <p className="mt-1 text-[11px] text-foreground-secondary">{note}</p>}</div>))}</section>}
      {!total && !error && <p className="text-sm text-foreground-secondary">Nenhuma sessão no recorte.</p>}

      {rows.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Comparação por {GROUP_LABEL[group].toLowerCase()}</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-2">{GROUP_LABEL[group]}</th><th>Sessões</th><th>Identif.</th><th>Qualif.</th><th>Desqualif.</th><th>Abandono</th><th>Agend.</th><th>Realiz.</th><th>Contratos</th><th>Gasto</th><th>CPL</th><th>CAC mídia</th></tr></thead>
            <tbody>{rows.map((r) => { const x = derive(r); const label = group === "form" ? (formList.find((y) => y.id === r.key)?.name ?? r.key) : group === "version" ? (versionList.find((y) => y.id === r.key)?.label ?? r.key) : r.key; return (
              <tr key={r.key} className="border-b border-border"><td className="py-2">{label}</td><td>{r.sessions}</td><td>{r.identified}</td><td>{r.qualified}</td><td>{r.disqualified}</td><td>{r.abandoned}</td><td>{r.scheduled}</td><td>{r.attended}</td><td>{r.won}</td><td>{brl(x.spend)}</td><td>{brl(x.cpl)}</td><td>{brl(x.cacMedia)}</td></tr>); })}</tbody>
          </table></div>
          <p className="mt-1 text-xs text-foreground-secondary">Gasto só existe por campanha, conjunto ou anúncio (vínculo por nome/ID Meta com utm_campaign, utm_term e utm_content). Em outras comparações aparece como indisponível.</p>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold">Análise por pergunta</h2>
        {!funnel ? <p className="text-sm text-foreground-secondary">Selecione uma versão no filtro para ver conversão, abandono e distribuição por pergunta.</p> : (
          <div className="space-y-3">
            <p className="text-xs text-foreground-secondary">Conclusão {pct(funnel.totals.completed, funnel.totals.sessions) ?? "indisponível"}% · Qualificação {pct(funnel.totals.qualified, funnel.totals.completed) ?? "indisponível"}% · {funnel.totals.abandoned} abandono(s) (inativos há mais de {INACTIVITY_HOURS}h) · {funnel.totals.in_progress} em andamento · desqualificação é decisão do critério, não desistência.</p>
            <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-2">Pergunta</th><th>Alcançaram</th><th>Responderam</th><th>Conversão</th><th>Abandono aqui</th><th>Respostas</th></tr></thead>
              <tbody>{funnel.questions.map((q) => (<tr key={q.id} className="border-b border-border align-top"><td className="py-2">{q.index + 1}. {q.question}</td><td>{q.reached}</td><td>{q.answered}</td><td>{pct(q.answered, q.reached) ?? "indisponível"}{q.reached ? "%" : ""}</td><td>{q.abandoned_here}</td><td className="text-xs">{q.distribution ? Object.entries(q.distribution).map(([k, c]) => `${k}: ${c}`).join(" · ") : "—"}</td></tr>))}</tbody></table>
            {Object.keys(funnel.reasons).length > 0 && <p className="text-xs">Motivos de desqualificação: {Object.entries(funnel.reasons).map(([k, c]) => `${k} (${c})`).join(", ")}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
