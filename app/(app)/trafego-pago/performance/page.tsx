import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { ActionForm } from "@/components/performance/action-form";
import { GroupCard, money } from "@/components/performance/group-card";
import { reevaluateAction, saveSettingsAction } from "@/lib/performance/actions";
import { CLASS_LABEL, ownBenchmarks, type Classification, type Group } from "@/lib/performance/engine";
import { loadSettings, type Db } from "@/lib/performance/load";
import type { ReportData } from "@/lib/performance/report";
import { RESULT_LABEL, type ResultKind } from "@/lib/meta-marketing/results";

const br = (d: string) => d.split("-").reverse().join("/");

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { profile, organization } = await getTenantContext();
  if (!can(profile.role, "traffic.write")) redirect("/trafego-pago");
  const { id } = await searchParams;
  const db = (await createClient()) as Db;
  const history = await db.from("performance_reports").select("id, report_date, revision, status, reevaluation, generated_at").eq("organization_id", organization.id)
    .order("report_date", { ascending: false }).order("revision", { ascending: false }).limit(60);
  if (history.error) return <p className="text-sm text-foreground-muted">Relatórios indisponíveis: erro de consulta ({history.error.code ?? "sem código"}). Se for PGRST205/42501, rode supabase/maintenance/09_diagnostico_cache_e_grants.sql.</p>;
  const list = history.data as Array<{ id: string; report_date: string; revision: number; status: string; reevaluation: boolean; generated_at: string }>;
  const selected = list.find((r) => r.id === id) ?? list[0];
  const report = selected ? ((await db.from("performance_reports").select("data").eq("organization_id", organization.id).eq("id", selected.id).single()).data?.data as ReportData | undefined) : undefined;
  const settings = await loadSettings(db, organization.id);
  const manage = can(profile.role, "performance.manage");
  const byKey = new Map<string, Group>((report?.groups ?? []).map((g) => [g.key, g]));
  const name = (key: string | null) => { const g = key ? byKey.get(key) : null; return g ? `${g.clientName} · ${g.label}` : "—"; };
  const own = report ? ownBenchmarks(report.groups, settings) : [];
  const increases = (report?.groups ?? []).filter((g) => (g.windows.d7.vsHistory?.variationPct ?? 0) > settings.tolerancePct);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Performance</h1>
        <p className="text-sm text-foreground-secondary">Relatório diário gerado após a sincronização, a partir das {settings.reportTime}. A Meta pode revisar os dados depois. <Link href="/trafego-pago" className="text-accent hover:underline">Voltar ao tráfego pago</Link></p>
      </div>
      {!report || !selected ? <Card><p className="text-sm text-foreground-secondary">Nenhum relatório ainda. O primeiro é gerado pelo job de sincronização.</p></Card> : (
        <>
          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">{br(selected.report_date)} · revisão {selected.revision}{selected.reevaluation && " · reavaliação"}</h2>
            {selected.status === "INCOMPLETE" && <p className="rounded-md bg-warning-subtle px-2 py-1 text-sm text-warning">Sincronização incompleta: {report.summary.staleAccounts.join(", ")}. Essas contas não foram classificadas.</p>}
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-foreground-secondary">Clientes monitorados</dt><dd className="text-xl font-semibold">{report.summary.monitored}</dd></div>
              {(Object.keys(CLASS_LABEL) as Classification[]).filter((k) => report.summary.counts[k] > 0).map((k) => <div key={k}><dt className="text-xs text-foreground-secondary">{CLASS_LABEL[k]}</dt><dd className="text-xl font-semibold">{report.summary.counts[k]}</dd></div>)}
              <div><dt className="text-xs text-foreground-secondary">Investido ontem</dt><dd className="text-xl font-semibold">{Object.entries(report.summary.spendYesterday).map(([c, v]) => money(v, c)).join(" · ") || "—"}</dd></div>
            </dl>
            <p className="text-sm">Melhor: {name(report.summary.best)}<br />Pior: {name(report.summary.worstGroup)}<br />Custo subiu em 7 dias: {increases.map((g) => `${g.clientName} · ${g.label}`).join("; ") || "nenhum"}<br />Investimento sem resultado: {report.groups.filter((g) => g.spendWithoutResult).map((g) => g.clientName).join(", ") || "nenhum"}</p>
          </Card>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Lista de atenção ({report.summary.attention.length})</h2>
            {report.summary.attention.map((k) => { const g = byKey.get(k)!; return <p key={k} className="text-sm"><Link href={`/trafego-pago/${g.clientId}`} className="text-accent hover:underline">{name(k)}</Link> — {CLASS_LABEL[g.classification]}. {g.reason}</p>; })}
          </section>
          {report.budget && (
            <section className="space-y-1">
              <h2 className="text-sm font-semibold">Verba das contas ({report.budget.length})</h2>
              {report.budget.length === 0 ? <p className="text-sm text-foreground-muted">Nenhuma conta precisando de recarga ou informação.</p> : report.budget.map((b) => <p key={`${b.clientName}${b.accountName}`} className="text-sm">{b.message}</p>)}
            </section>
          )}
          {(Object.keys(RESULT_LABEL) as ResultKind[]).map((kind) => { const groups = report.groups.filter((g) => g.kind === kind); return groups.length > 0 && (
            <details key={kind} className="space-y-3"><summary className="cursor-pointer text-sm font-semibold">{RESULT_LABEL[kind]} ({groups.length})</summary><div className="mt-2 space-y-3">{groups.map((g) => <GroupCard key={g.key} group={g} showClient />)}</div></details>
          ); })}
          <Card className="p-4">
            <h2 className="text-sm font-semibold">Referências próprias da Qarvon (30 dias, agregadas)</h2>
            <p className="text-xs text-foreground-secondary">Mínimo de {settings.minAccountsOwnBenchmark} clientes distintos. Não substituem o mercado automaticamente.</p>
            {own.length === 0 ? <p className="mt-2 text-sm text-foreground-muted">Ainda sem amostra suficiente.</p> : own.map((o) => (
              <p key={`${o.niche}${o.kind}${o.region}${o.currency}`} className="mt-2 text-sm">{o.niche} · {RESULT_LABEL[o.kind]}{o.region ? ` · ${o.region}` : ""}: agregado {money(o.cost, o.currency)}, mediana {money(o.median, o.currency)}{o.p25 !== null && ` (p25 ${money(o.p25, o.currency)} – p75 ${money(o.p75, o.currency)})`} · {o.accounts} contas · {o.results} resultados · {money(o.spend, o.currency)} · confiança {o.accounts >= 10 ? "média" : "baixa"}</p>
            ))}
          </Card>
          {manage && <ActionForm action={reevaluateAction} submit="Reavaliar esta data com os parâmetros atuais"><input type="hidden" name="date" value={selected.report_date} /></ActionForm>}
        </>
      )}
      {list.length > 1 && <details><summary className="cursor-pointer text-sm font-semibold">Histórico</summary><ul className="mt-2 space-y-1 text-sm">{list.map((r) => <li key={r.id}><Link href={`/trafego-pago/performance?id=${r.id}`} className="text-accent hover:underline">{br(r.report_date)} · revisão {r.revision}</Link> · {r.status === "COMPLETE" ? "completo" : "incompleto"}{r.reevaluation && " · reavaliação"}</li>)}</ul></details>}
      {manage && (
        <details className="rounded-md border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Parâmetros globais</summary>
          <ActionForm action={saveSettingsAction} submit="Salvar" className="mt-3 grid gap-3 sm:grid-cols-3">
            {([["tolerance_pct", "Tolerância (%)", settings.tolerancePct], ["critical_pct", "Crítico acima de (%)", settings.criticalPct], ["min_conversations", "Mínimo de conversas", settings.minResults.CONVERSATIONS], ["min_leads", "Mínimo de leads", settings.minResults.LEADS], ["min_purchases", "Mínimo de compras", settings.minResults.PURCHASES], ["no_result_spend", "Alertar gasto sem resultado a partir de", settings.noResultSpend], ["max_data_age_hours", "Idade máxima dos dados (h)", settings.maxDataAgeHours], ["min_accounts_own_benchmark", "Mínimo de clientes (referência própria)", settings.minAccountsOwnBenchmark]] as const).map(([n, label, v]) => (
              <label key={n} className="text-xs">{label}<input name={n} inputMode="decimal" defaultValue={v} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>))}
            <label className="text-xs">Horário do relatório<input type="time" name="report_time" defaultValue={settings.reportTime} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
