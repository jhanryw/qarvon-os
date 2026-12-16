import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/performance/action-form";
import { deactivateProfileAction, linkCampaignAction, saveProfileAction } from "@/lib/performance/actions";
import { isHypothesis, METRICS, type BenchmarkMetric } from "@/lib/growth/benchmarks";
import { all, type Db } from "@/lib/performance/load";

const field = "mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm";
const KINDS = { CONVERSATIONS: "WhatsApp / mensagens", LEADS: "Formulários / leads", PURCHASES: "Vendas no site" };

/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts */
export async function ProfileConfig({ clientId }: { clientId: string }) {
  const { organizationId } = await getTenantContext();
  const db = (await createClient()) as Db;
  const q = (table: string, columns: string) => db.from(table).select(columns).eq("organization_id", organizationId);
  const [profiles, accounts, niches, benchmarks] = await Promise.all([
    q("performance_profiles", "*").eq("client_id", clientId).eq("active", true).order("label"),
    q("ad_accounts", "id, name").eq("client_id", clientId).is("removed_at", null),
    q("growth_niches", "id, name").eq("active", true).order("name"),
    all<any>(() => q("growth_benchmarks", "id, niche, metric, value, platform, source_kind, is_approximation").is("archived_at", null).eq("is_demo", false).in("metric", ["CPL", "COST_PER_CONVERSATION", "CPA_PURCHASE"]).order("niche").order("id"), "referências")
      .then((data) => ({ data }), () => ({ data: [] as any[] })),
  ]);
  if (profiles.error) return <p className="text-sm text-foreground-muted">Inteligência de performance indisponível (verifique se a migration foi aplicada).</p>;
  const accountIds = (accounts.data ?? []).map((a: any) => a.id);
  const [campaigns, links] = await Promise.all([
    accountIds.length ? q("campaigns", "id, name, status").in("ad_account_id", accountIds).order("status").order("name").limit(200) : { data: [] },
    q("performance_campaign_links", "campaign_id, profile_id"),
  ]);
  const linked = new Map<string, string>((links.data ?? []).map((l: any) => [l.campaign_id, l.profile_id]));

  const form = (p: any) => (
    <ActionForm action={saveProfileAction} submit={p ? "Salvar alterações" : "Adicionar modelo"} clearOnSuccess={!p} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="id" value={p?.id ?? ""} />
      <label className="text-xs">Nome do modelo<input name="label" required maxLength={120} defaultValue={p?.label} placeholder="Varejo, Atacado, Revendedoras…" className={field} /></label>
      <label className="text-xs">Tipo de campanha<select name="result_kind" defaultValue={p?.result_kind ?? "CONVERSATIONS"} className={field}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-xs">Conta de anúncios<select name="ad_account_id" defaultValue={p?.ad_account_id ?? ""} className={field}><option value="">Todas do cliente</option>{(accounts.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label className="text-xs">Nicho principal<select name="niche_id" defaultValue={p?.niche_id ?? ""} className={field}><option value="">—</option>{(niches.data ?? []).map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
      <label className="text-xs">Subnichos (separados por vírgula)<input name="sub_niches" defaultValue={p?.sub_niches?.join(", ")} className={field} /></label>
      <label className="text-xs">Modelo de negócio<input name="business_model" defaultValue={p?.business_model ?? ""} className={field} /></label>
      <label className="text-xs">Objetivo<input name="objective" defaultValue={p?.objective ?? ""} className={field} /></label>
      <label className="text-xs">Região<input name="region" defaultValue={p?.region ?? ""} className={field} /></label>
      <label className="text-xs">Referência de comparação<select name="benchmark_id" defaultValue={p?.benchmark_id ?? ""} className={field}><option value="">Automática pelo nicho</option>{(benchmarks.data ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.niche} · {METRICS[b.metric as BenchmarkMetric].label} = {Number(b.value)}{b.platform ? ` · ${b.platform}` : ""}{isHypothesis(b) ? " · estimativa" : ""}</option>)}</select></label>
      <label className="text-xs">Meta de custo por resultado<input name="goal_cost" inputMode="decimal" defaultValue={p?.goal_cost ?? ""} className={field} /></label>
      <label className="text-xs">Meta de ROAS (vendas)<input name="goal_roas" inputMode="decimal" defaultValue={p?.goal_roas ?? ""} className={field} /></label>
      <label className="text-xs">Origem da meta<select name="goal_source" defaultValue={p?.goal_source ?? ""} className={field}><option value="">—</option><option value="CONTRACT">Contrato</option><option value="CUSTOM">Personalizada</option></select></label>
      <label className="text-xs">Tolerância % (vazio = global)<input name="tolerance_pct" inputMode="decimal" defaultValue={p?.tolerance_pct ?? ""} className={field} /></label>
      <label className="text-xs">Crítico acima de % (vazio = global)<input name="critical_pct" inputMode="decimal" defaultValue={p?.critical_pct ?? ""} className={field} /></label>
      <label className="text-xs">Amostra mínima (vazio = global)<input name="min_results" inputMode="numeric" defaultValue={p?.min_results ?? ""} className={field} /></label>
    </ActionForm>
  );

  return (
    <div className="space-y-4">
      {(profiles.data ?? []).map((p: any) => (
        <Card key={p.id} className="p-4">
          <details><summary className="cursor-pointer text-sm font-semibold">{p.label} · {KINDS[p.result_kind as keyof typeof KINDS]}</summary>{form(p)}
            <ActionForm action={deactivateProfileAction} submit="Desativar modelo" className="mt-2"><input type="hidden" name="id" value={p.id} /></ActionForm></details>
        </Card>
      ))}
      <Card className="p-4"><details open={!profiles.data?.length}><summary className="cursor-pointer text-sm font-semibold">Novo modelo de performance</summary>{form(null)}</details></Card>
      {(campaigns.data ?? []).length > 0 && !!profiles.data?.length && (
        <Card className="space-y-2 p-4">
          <h3 className="text-sm font-semibold">Campanhas → modelo</h3>
          <p className="text-xs text-foreground-secondary">Sem vínculo, a campanha usa o único modelo do mesmo tipo (da conta ou do cliente). Com mais de um, vincule aqui.</p>
          {(campaigns.data ?? []).map((c: any) => (
            <ActionForm key={c.id} action={linkCampaignAction} submit="Vincular" className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-2 text-sm">
              <input type="hidden" name="campaign_id" value={c.id} /><span className="min-w-40 flex-1">{c.name} <span className="text-xs text-foreground-muted">{c.status}</span></span>
              <select name="profile_id" defaultValue={linked.get(c.id) ?? ""} aria-label={`Modelo de ${c.name}`} className="rounded-md border border-border bg-surface px-2 py-1 text-sm"><option value="">Automático</option>{(profiles.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            </ActionForm>
          ))}
        </Card>
      )}
    </div>
  );
}
