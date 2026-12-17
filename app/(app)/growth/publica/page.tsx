import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { defaultRange } from "@/lib/public-forms/analytics";
import { getCalcAnalytics, getPublicConfig, listBenchmarks } from "@/lib/growth/queries";
import { ORIGIN_LABEL } from "@/lib/growth/compat";
import { METRICS } from "@/lib/growth/benchmarks";
import { PublicAdmin } from "./admin";

export const dynamic = "force-dynamic";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const pc = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 1000) / 10}%` : "indisponível");

export default async function PublicCalcAdminPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePageAccess("growth.benchmarks");
  const sp = await searchParams; const def = defaultRange();
  const from = sp.from && DATE.test(sp.from) ? sp.from : def.from, to = sp.to && DATE.test(sp.to) ? sp.to : def.to;
  const [config, benchmarks, a] = await Promise.all([getPublicConfig(), listBenchmarks(), getCalcAnalytics(from, to)]);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between"><h1 className="text-lg font-semibold">Calculadora pública</h1><Link href="/growth" className="text-sm underline">Voltar ao Growth</Link></div>
      <PublicAdmin config={config} benchmarks={benchmarks.map((b) => ({ id: b.id, label: `${b.niche} · ${METRICS[b.metric].label} = ${b.value}`, origin: ORIGIN_LABEL[b.origin_class], approved: b.public_approved, blocked: b.is_demo || b.origin_class === "OS_B2B_ACQUISITION" || b.currency !== "BRL" }))} />
      <section>
        <form className="mb-2 flex items-center gap-2 text-sm"><h2 className="text-sm font-semibold">Analytics da calculadora (origem separada dos formulários)</h2>
          <input type="date" name="from" defaultValue={from} className="rounded-md border border-border bg-surface px-2 py-1" /><input type="date" name="to" defaultValue={to} className="rounded-md border border-border bg-surface px-2 py-1" /><button className="rounded-md border border-border px-3 py-1">Aplicar</button></form>
        {!a ? <p className="text-sm text-foreground-secondary">Indisponível.</p> : (<>
          <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">{([
            ["Sessões iniciadas", a.sessions, "Visitas sem interação não são mensuráveis."], ["Simulações iniciadas", a.simulations_started], ["Simulações completas", a.simulations_completed, pc(a.simulations_completed, a.sessions) + " das sessões"],
            ["Contatos identificados", a.contacts_identified, pc(a.contacts_identified, a.simulations_completed) + " das simulações"], ["Relatórios solicitados", a.reports_requested], ["Leads vinculados ao CRM", a.leads_linked],
            ["Cliques em agendar", a.schedule_clicks], ["Reuniões confirmadas", a.meetings_confirmed, "Agendamento criado na agenda (não o clique)"], ["Contratos conquistados", a.contracts_won, "Negócios ganhos de leads desta origem"],
          ] as Array<[string, number, string?]>).map(([k, v, n]) => <div key={k} className="rounded-md border border-border p-3"><p className="text-xs text-foreground-secondary">{k}</p><p className="text-lg font-semibold">{v}</p>{n && <p className="text-[11px] text-foreground-secondary">{n}</p>}</div>)}</div>
          <p className="mt-2 text-xs text-foreground-secondary">Etapas concluídas (sessões que chegaram a cada etapa): {Object.entries(a.steps).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"}. Sessões, contatos e oportunidades são contagens distintas; gasto, CAC e receita ficam nos módulos financeiros e de aquisição.</p>
          {a.by_source.length > 0 && <div className="overflow-x-auto">
<table className="mt-2 w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Origem (utm_source)</th><th>Sessões</th><th>Completas</th><th>Contatos</th><th>Reuniões</th><th>Contratos</th></tr></thead>
            <tbody>{a.by_source.map((s) => <tr key={s.source} className="border-b border-border"><td className="py-1">{s.source}</td><td>{s.sessions}</td><td>{s.completed}</td><td>{s.contacts}</td><td>{s.meetings}</td><td>{s.won}</td></tr>)}</tbody></table>
</div>}
        </>)}
      </section>
    </div>
  );
}
