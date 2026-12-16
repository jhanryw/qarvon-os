// Carregamento dos dados do monitor. Recebe o cliente Supabase: sessão do usuário (RLS) nas telas,
// service role no job. Sempre filtra por organização. Pagina para não sofrer truncamento (db-max-rows).
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { DEFAULT_SETTINGS, type Day, type Input, type Settings } from "@/lib/performance/engine";
import type { Benchmark } from "@/lib/growth/benchmarks";
import { AppError } from "@/lib/errors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
export type Db = any;
const PAGE = 1000;
const HISTORY_DAYS = 62;

export async function all<T>(query: () => Db, what: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) throw new AppError("DATABASE_ERROR", `Falha ao consultar ${what}.`, error);
    if (!data?.length) return rows;
    rows.push(...(data as T[]));
    // o servidor pode limitar abaixo de PAGE: avança pelo que veio
    from += data.length;
  }
}
export const chunks = <T,>(list: T[], size = 100) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

export async function loadSettings(db: Db, organizationId: string): Promise<Settings> {
  const { data, error } = await db.from("performance_settings").select("*").eq("organization_id", organizationId).maybeSingle();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar parâmetros de performance.", error);
  if (!data) return DEFAULT_SETTINGS;
  return {
    tolerancePct: Number(data.tolerance_pct), criticalPct: Number(data.critical_pct),
    minResults: { CONVERSATIONS: data.min_conversations, LEADS: data.min_leads, PURCHASES: data.min_purchases },
    noResultSpend: Number(data.no_result_spend), maxDataAgeHours: data.max_data_age_hours, reportTime: String(data.report_time).slice(0, 5),
    minAccountsOwnBenchmark: data.min_accounts_own_benchmark,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do PostgREST mapeadas abaixo */
export async function loadInput(db: Db, organizationId: string, now: Date, options: { clientId?: string; until?: string } = {}): Promise<Input> {
  const table = (name: string, columns: string, order = "id") => () => db.from(name).select(columns).eq("organization_id", organizationId).order(order);
  const accountRows = await all<any>(() => {
    const q = table("ad_accounts", "id, client_id, name, currency, timezone, last_synced_at")().not("client_id", "is", null).is("removed_at", null);
    return options.clientId ? q.eq("client_id", options.clientId) : q;
  }, "contas");
  const accountIds: string[] = accountRows.map((a) => a.id);
  const clientIds = [...new Set(accountRows.map((a) => a.client_id as string))];

  const inAccounts = async (name: string, columns: string) => (await Promise.all(chunks(accountIds).map((ids) => all<any>(() => table(name, columns)().in("ad_account_id", ids), name)))).flat();
  const since = addDays(options.until ?? dateInTimezone("UTC", now), -HISTORY_DAYS);
  const days = async (entity: "AD_SET" | "AD_ACCOUNT"): Promise<Day[]> => (await Promise.all(chunks(accountIds).map((ids) =>
    all<any>(() => table("ad_metrics_daily", "entity_id, date, spend, conversations_started, leads, purchases, conversion_value")().eq("entity_type", entity).in("ad_account_id", ids).gte("date", since), "métricas")))).flat()
    .map((r) => ({ entityId: r.entity_id, date: r.date, spend: Number(r.spend), conversations: num(r.conversations_started), leads: num(r.leads), purchases: num(r.purchases), revenue: num(r.conversion_value) }));

  const [clients, campaigns, adSets, adSetDays, accountDays, profiles, links, niches, benchmarks, syncs] = await Promise.all([
    clientIds.length ? all<any>(() => table("clients", "id, trade_name")().in("id", clientIds), "clientes") : [],
    inAccounts("campaigns", "id, ad_account_id, name, status, objective"),
    inAccounts("ad_sets", "id, campaign_id, ad_account_id, optimization_goal, destination_type, promoted_custom_event_type"),
    days("AD_SET"), days("AD_ACCOUNT"),
    all<any>(() => (options.clientId ? table("performance_profiles", "*")().eq("client_id", options.clientId) : table("performance_profiles", "*")()), "modelos"),
    all<any>(table("performance_campaign_links", "campaign_id, profile_id", "campaign_id"), "vínculos"),
    all<any>(table("growth_niches", "id, name"), "nichos"),
    all<Benchmark>(table("growth_benchmarks", "*"), "referências"),
    Promise.all(accountIds.map(async (id) => {
      const { data, error } = await db.from("sync_log").select("status").eq("organization_id", organizationId).eq("ad_account_id", id).neq("status", "RUNNING").order("started_at", { ascending: false }).limit(1);
      if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar sincronizações.", error);
      return [id, data?.[0]?.status ?? null] as const;
    })),
  ]);
  const status = new Map(syncs);
  const niche = new Map(niches.map((n) => [n.id, n.name as string]));

  return {
    clients: clients.map((c) => ({ id: c.id, name: c.trade_name })),
    accounts: accountRows.map((a) => ({ id: a.id, clientId: a.client_id, name: a.name, currency: a.currency, timezone: a.timezone, lastSyncedAt: a.last_synced_at, lastSyncStatus: status.get(a.id) ?? null })),
    campaigns: campaigns.map((c) => ({ id: c.id, accountId: c.ad_account_id, name: c.name, status: c.status, objective: c.objective })),
    adSets: adSets.map((a) => ({ id: a.id, campaignId: a.campaign_id, accountId: a.ad_account_id, optimizationGoal: a.optimization_goal, destinationType: a.destination_type, promotedEvent: a.promoted_custom_event_type })),
    adSetDays, accountDays,
    profiles: profiles.map((p) => ({
      id: p.id, clientId: p.client_id, adAccountId: p.ad_account_id, label: p.label, resultKind: p.result_kind, nicheName: niche.get(p.niche_id) ?? null,
      businessModel: p.business_model, region: p.region, benchmarkId: p.benchmark_id, goalCost: num(p.goal_cost), goalRoas: num(p.goal_roas), goalSource: p.goal_source,
      tolerancePct: num(p.tolerance_pct), criticalPct: num(p.critical_pct), minResults: num(p.min_results), active: p.active,
    })),
    links: links.map((l) => ({ campaignId: l.campaign_id, profileId: l.profile_id })),
    benchmarks,
  };
}
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
