// Métricas diárias em lote para o motor: poucas consultas por organização, nenhuma por cliente. Somas primeiro,
// razões depois (nunca média de percentuais). Dado ausente nunca vira zero.
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { resolveAdSetResult, type ResultKind } from "@/lib/meta-marketing/results";
import { isFresh, type Account } from "@/lib/performance/engine";
import { all, loadSettings, type Db } from "@/lib/performance/load";
import { localTime } from "@/lib/performance/report";

export type GroupKind = ResultKind | "OTHER"; // OTHER = tráfego, alcance…: só CTR, CPM e CPC

export interface MetricDay {
  date: string; spend: number; impressions: number | null; clicks: number | null; linkClicks: number | null;
  results: number | null; revenue: number | null;
}
export interface Group { clientId: string; currency: string; kind: GroupKind; accountIds: string[]; active: boolean; days: MetricDay[] }
export interface Goal { clientId: string; kind: ResultKind; cost: number | null; roas: number | null }
export interface AccountState { id: string; clientId: string; currency: string; timezone: string; fresh: boolean; firstDate: string | null; spendByDate: Record<string, number>; partialDates?: string[] }
export interface MetricData { groups: Group[]; accounts: AccountState[]; goals: Goal[] }

export interface Range { since: string; until: string }
export interface Totals {
  spend: number; results: number | null; cost: number | null; roas: number | null; ctr: number | null; ctrLink: number | null;
  cpm: number | null; cpc: number | null; cpcLink: number | null; revenue: number | null;
}

// a Meta ainda ajusta o dia anterior na madrugada: só vale sincronização concluída a partir desta hora (fuso da conta)
const SETTLED_FROM = "06:00";
// conjuntos somando menos que isto do total da conta = o dia ainda não foi gravado por inteiro
const MIN_COVERAGE = 0.9;

/** a janela inteira está gravada para a conta */
export const whole = (a: Pick<AccountState, "firstDate" | "partialDates">, since: string, until: string) =>
  a.firstDate !== null && a.firstDate <= since && !a.partialDates?.some((d) => d >= since && d <= until);

const ratio = (a: number, b: number, factor = 1) => (b > 0 ? (a / b) * factor : null);

export function totals(days: MetricDay[], range: Range): Totals {
  // cada razão usa só as linhas que têm os dois lados, para um dado ausente não distorcer o percentual
  const sums = { spend: 0, results: 0, revenue: 0, resultSpend: 0, revenueSpend: 0, imp: 0, impSpend: 0, clicks: 0, clickImp: 0, clickSpend: 0, link: 0, linkImp: 0, linkSpend: 0 };
  let hasResults = false, hasRevenue = false;
  for (const d of days) {
    if (d.date < range.since || d.date > range.until) continue;
    sums.spend += d.spend;
    if (d.results !== null) { hasResults = true; sums.results += d.results; sums.resultSpend += d.spend; }
    if (d.revenue !== null) { hasRevenue = true; sums.revenue += d.revenue; sums.revenueSpend += d.spend; }
    if (d.impressions === null) continue;
    sums.imp += d.impressions; sums.impSpend += d.spend;
    if (d.clicks !== null) { sums.clicks += d.clicks; sums.clickImp += d.impressions; sums.clickSpend += d.spend; }
    if (d.linkClicks !== null) { sums.link += d.linkClicks; sums.linkImp += d.impressions; sums.linkSpend += d.spend; }
  }
  return {
    spend: Math.round(sums.spend * 100) / 100,
    results: hasResults ? sums.results : null,
    cost: hasResults ? ratio(sums.resultSpend, sums.results) : null,
    revenue: hasRevenue ? Math.round(sums.revenue * 100) / 100 : null,
    roas: hasRevenue ? ratio(sums.revenue, sums.revenueSpend) : null,
    ctr: ratio(sums.clicks, sums.clickImp, 100),
    ctrLink: ratio(sums.link, sums.linkImp, 100),
    cpm: ratio(sums.impSpend, sums.imp, 1000),
    cpc: ratio(sums.clickSpend, sums.clicks),
    cpcLink: ratio(sums.linkSpend, sums.link),
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do PostgREST mapeadas abaixo */
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function loadMetricData(db: Db, organizationId: string, now: Date, days: number): Promise<MetricData> {
  const table = (name: string, columns: string, order = "id") => () => db.from(name).select(columns).eq("organization_id", organizationId).order(order);
  const since = addDays(dateInTimezone("UTC", now), -days);
  const metrics = (entity: string, columns: string) => all<any>(() => table("ad_metrics_daily", columns)().eq("entity_type", entity).gte("date", since), "métricas");
  const [accounts, campaigns, adSets, adSetDays, accountDays, profiles, syncs, settings] = await Promise.all([
    all<any>(() => table("ad_accounts", "id, client_id, currency, timezone, last_synced_at")().not("client_id", "is", null).is("removed_at", null), "contas"),
    all<any>(table("campaigns", "id, status, objective"), "campanhas"),
    all<any>(table("ad_sets", "id, campaign_id, ad_account_id, optimization_goal, destination_type, promoted_custom_event_type"), "conjuntos"),
    metrics("AD_SET", "entity_id, date, spend, impressions, clicks, link_clicks, conversations_started, leads, purchases, conversion_value"),
    metrics("AD_ACCOUNT", "ad_account_id, date, spend"),
    all<any>(() => table("performance_profiles", "client_id, result_kind, goal_cost, goal_roas")().eq("active", true), "metas"),
    all<any>(() => db.from("sync_log").select("ad_account_id, status").eq("organization_id", organizationId).neq("status", "RUNNING")
      .gte("started_at", new Date(now.getTime() - 3 * 86_400_000).toISOString()).order("started_at", { ascending: false }), "sincronizações"),
    loadSettings(db, organizationId),
  ]);
  const lastStatus = new Map<string, Account["lastSyncStatus"]>();
  for (const s of syncs) if (!lastStatus.has(s.ad_account_id)) lastStatus.set(s.ad_account_id, s.status);

  const states = new Map<string, AccountState>(accounts.map((a) => [a.id, {
    id: a.id, clientId: a.client_id, currency: a.currency, timezone: a.timezone, firstDate: null, spendByDate: {},
    fresh: isFresh({ lastSyncedAt: a.last_synced_at, lastSyncStatus: lastStatus.get(a.id) ?? null, timezone: a.timezone } as Account, now, settings.maxDataAgeHours)
      && localTime(a.timezone, new Date(a.last_synced_at)) >= SETTLED_FROM,
  }]));
  for (const row of accountDays) {
    const a = states.get(row.ad_account_id);
    if (!a) continue;
    a.spendByDate[row.date] = (a.spendByDate[row.date] ?? 0) + Number(row.spend);
    if (!a.firstDate || row.date < a.firstDate) a.firstDate = row.date;
  }

  const campaignOf = new Map(campaigns.map((c) => [c.id, c]));
  const groups = new Map<string, Group>();
  const members = new Map<string, { group: Group; kind: GroupKind }>();
  for (const s of adSets) {
    const account = states.get(s.ad_account_id), campaign = campaignOf.get(s.campaign_id);
    if (!account || !campaign) continue;
    const res = resolveAdSetResult({ optimizationGoal: s.optimization_goal, destinationType: s.destination_type, promotedCustomEvent: s.promoted_custom_event_type, campaignObjective: campaign.objective });
    const kind: GroupKind = res.status === "MAPPED" ? res.kind : "OTHER";
    const key = `${account.clientId}:${kind}:${account.currency}`;
    const group = groups.get(key) ?? groups.set(key, { clientId: account.clientId, currency: account.currency, kind, accountIds: [], active: false, days: [] }).get(key)!;
    if (!group.accountIds.includes(account.id)) group.accountIds.push(account.id);
    if (campaign.status === "ACTIVE") group.active = true;
    members.set(s.id, { group, kind });
  }
  const adSetAccount = new Map(adSets.map((s) => [s.id, s.ad_account_id]));
  const bySet = new Map<string, number>();
  for (const r of adSetDays) {
    const m = members.get(r.entity_id);
    if (!m) continue;
    const key = `${adSetAccount.get(r.entity_id)}|${r.date}`;
    bySet.set(key, (bySet.get(key) ?? 0) + Number(r.spend));
    const results = m.kind === "CONVERSATIONS" ? r.conversations_started : m.kind === "LEADS" ? r.leads : m.kind === "PURCHASES" ? r.purchases : null;
    m.group.days.push({
      date: r.date, spend: Number(r.spend), impressions: num(r.impressions), clicks: num(r.clicks), linkClicks: num(r.link_clicks),
      results: num(results), revenue: m.kind === "PURCHASES" ? num(r.conversion_value) : null,
    });
  }
  for (const a of states.values()) {
    a.partialDates = Object.entries(a.spendByDate).filter(([date, spend]) => (bySet.get(`${a.id}|${date}`) ?? 0) < spend * MIN_COVERAGE).map(([date]) => date);
  }
  return {
    groups: [...groups.values()], accounts: [...states.values()],
    goals: profiles.map((p) => ({ clientId: p.client_id, kind: p.result_kind, cost: num(p.goal_cost), roas: num(p.goal_roas) })),
  };
}
