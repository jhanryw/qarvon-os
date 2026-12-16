// Performance Monitor — avaliação pura e determinística (docs/growth/PERFORMANCE_MONITOR.md).
// Custo = Σ investimento ÷ Σ resultados (nunca média de dias). Dado ausente nunca vira zero.
import { consolidateResultKind, resolveAdSetResult, RESULT_LABEL, type ResultKind, type ResultUnit } from "@/lib/meta-marketing/results";
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { best, isStale } from "@/lib/growth/select";
import { isHypothesis } from "@/lib/growth/benchmarks";
import { checkCompatibility } from "@/lib/growth/compat";
import { normalize } from "@/lib/growth/niches";
import type { Benchmark, BenchmarkMetric, ConversionType } from "@/lib/growth/benchmarks";

export type Classification = "ABOVE" | "WITHIN" | "BELOW" | "CRITICAL" | "INSUFFICIENT" | "STALE" | "NO_CAMPAIGN";
export const CLASS_LABEL: Record<Classification, string> = {
  ABOVE: "Acima do esperado", WITHIN: "Dentro do esperado", BELOW: "Abaixo do esperado", CRITICAL: "Crítico",
  INSUFFICIENT: "Dados insuficientes", STALE: "Dados desatualizados", NO_CAMPAIGN: "Sem campanha ativa",
};
// pior primeiro: usado para resumir um cliente com vários modelos
const SEVERITY: Classification[] = ["CRITICAL", "BELOW", "STALE", "INSUFFICIENT", "WITHIN", "ABOVE", "NO_CAMPAIGN"];
export const worst = (list: Classification[]): Classification => SEVERITY.find((c) => list.includes(c)) ?? "NO_CAMPAIGN";

export type WindowKey = "yesterday" | "d7" | "d30" | "mtd";
export const WINDOW_LABEL: Record<WindowKey, string> = { yesterday: "Ontem", d7: "7 dias", d30: "30 dias", mtd: "Mês até ontem" };
export const WINDOWS = Object.keys(WINDOW_LABEL) as WindowKey[];

export interface Settings {
  tolerancePct: number; criticalPct: number; minResults: Record<ResultKind, number>;
  noResultSpend: number; maxDataAgeHours: number; reportTime: string; minAccountsOwnBenchmark: number;
}
export const DEFAULT_SETTINGS: Settings = {
  tolerancePct: 10, criticalPct: 30, minResults: { CONVERSATIONS: 10, LEADS: 10, PURCHASES: 5 },
  noResultSpend: 50, maxDataAgeHours: 24, reportTime: "08:00", minAccountsOwnBenchmark: 3,
};

export interface Profile {
  id: string; clientId: string; adAccountId: string | null; label: string; resultKind: ResultKind;
  nicheName: string | null; businessModel: string | null; region: string | null; benchmarkId: string | null;
  goalCost: number | null; goalRoas: number | null; goalSource: "CONTRACT" | "CUSTOM" | null;
  tolerancePct: number | null; criticalPct: number | null; minResults: number | null; active: boolean;
}
export interface Account { id: string; clientId: string; name: string; currency: string; timezone: string; lastSyncedAt: string | null; lastSyncStatus: "SUCCESS" | "FAILED" | null }
export interface CampaignInfo { id: string; accountId: string; name: string; status: string; objective: string | null }
export interface AdSetInfo { id: string; campaignId: string; accountId: string; optimizationGoal: string | null; destinationType: string | null; promotedEvent: string | null }
export interface Day { entityId: string; date: string; spend: number; conversations: number | null; leads: number | null; purchases: number | null; revenue: number | null }
export interface Input {
  clients: Array<{ id: string; name: string }>; accounts: Account[]; campaigns: CampaignInfo[]; adSets: AdSetInfo[];
  adSetDays: Day[]; accountDays: Day[]; profiles: Profile[]; links: Array<{ campaignId: string; profileId: string }>; benchmarks: Benchmark[];
}

export interface Range { since: string; until: string }
export function windowRange(key: WindowKey, yesterday: string): { current: Range; previous: Range } {
  if (key === "mtd") {
    const since = `${yesterday.slice(0, 8)}01`;
    const lastOfPrevious = addDays(since, -1);
    const prevSince = `${lastOfPrevious.slice(0, 8)}01`;
    const sameDay = addDays(prevSince, Number(yesterday.slice(8)) - 1);
    return { current: { since, until: yesterday }, previous: { since: prevSince, until: sameDay < lastOfPrevious ? sameDay : lastOfPrevious } };
  }
  const n = key === "yesterday" ? 1 : key === "d7" ? 7 : 30;
  const since = addDays(yesterday, 1 - n);
  return { current: { since, until: yesterday }, previous: { since: addDays(since, -n), until: addDays(since, -1) } };
}
export const yesterdayFor = (timezone: string, now: Date) => addDays(dateInTimezone(timezone, now), -1);

// O dia de ontem só está completo se a última sincronização bem-sucedida terminou depois dele.
export function isFresh(a: Account, now: Date, maxAgeHours: number): boolean {
  if (a.lastSyncStatus !== "SUCCESS" || !a.lastSyncedAt) return false;
  const at = new Date(a.lastSyncedAt);
  return now.getTime() - at.getTime() <= maxAgeHours * 3_600_000 && dateInTimezone(a.timezone, at) > yesterdayFor(a.timezone, now);
}

export interface Stats { spend: number; results: number | null; cost: number | null; roas: number | null; revenue: number | null; partial: boolean }
export interface Comparison { reference: number; variationPct: number; classification: "ABOVE" | "WITHIN" | "BELOW" | "CRITICAL" }
export interface BenchmarkRef { id: string; value: number; source: string; referenceDate: string; confidence: string; stale: boolean; approximation: boolean; hypothesis?: boolean; suggestedTarget?: number | null }
export interface Group {
  key: string; clientId: string; clientName: string; profileId: string | null; label: string; kind: ResultKind; currency: string;
  niche: string | null; region: string | null; accountIds: string[]; campaigns: Array<{ id: string; name: string }>;
  windows: Record<WindowKey, { current: Stats; previous: Stats | null; vsHistory: Comparison | null }>;
  benchmark: BenchmarkRef | null; goalCost: number | null; goalRoas: number | null; goalSource: string | null;
  vsBenchmark: Comparison | null; vsGoal: Comparison | null;
  classification: Classification; reason: string; preliminary: boolean; spendWithoutResult: boolean;
}

// badness > 0 = pior que a referência (custo maior ou ROAS menor)
export function classify(badness: number, tolerancePct: number, criticalPct: number): Comparison["classification"] {
  const pct = Math.round(badness * 1e6) / 1e4;
  if (pct < -tolerancePct) return "ABOVE";
  if (pct <= tolerancePct) return "WITHIN";
  return pct <= criticalPct ? "BELOW" : "CRITICAL";
}
const compareCost = (cost: number | null, reference: number | null, t: number, c: number): Comparison | null =>
  cost === null || !reference ? null : { reference, variationPct: Math.round((cost / reference - 1) * 1000) / 10, classification: classify(cost / reference - 1, t, c) };

const METRIC: Record<ResultKind, { metric: BenchmarkMetric; types: Array<ConversionType | null> }> = {
  CONVERSATIONS: { metric: "COST_PER_CONVERSATION", types: ["CONVERSATION", null] },
  LEADS: { metric: "CPL", types: ["LEAD", null] },
  PURCHASES: { metric: "CPA_PURCHASE", types: ["PURCHASE", null] },
};
export function marketBenchmark(all: Benchmark[], p: Pick<Profile, "benchmarkId" | "nicheName" | "resultKind"> | null, currency: string, now: Date): BenchmarkRef | null {
  if (!p) return null;
  const usable = all.filter((b) => !b.is_demo && !b.archived_at && checkCompatibility("CLIENT_DEMAND", b, currency).ok);
  const wanted = METRIC[p.resultKind];
  const chosen = p.benchmarkId
    ? usable.find((b) => b.id === p.benchmarkId && b.metric === wanted.metric) ?? null
    : p.nicheName ? best(usable.filter((b) => normalize(b.niche) === normalize(p.nicheName!)), wanted.metric, "Meta", wanted.types) : null;
  return chosen && { id: chosen.id, value: Number(chosen.value), source: chosen.source, referenceDate: chosen.reference_date, confidence: chosen.confidence, stale: isStale(chosen, now), approximation: !!chosen.is_approximation,
    hypothesis: isHypothesis(chosen), suggestedTarget: chosen.suggested_target ? Number(chosen.suggested_target) : null };
}

function profileFor(input: Input, campaign: CampaignInfo, clientId: string, kind: ResultKind): Profile | null {
  const link = input.links.find((l) => l.campaignId === campaign.id);
  if (link) {
    // a conta pode ter sido movida de cliente depois do vínculo: o modelo precisa continuar sendo do cliente
    const p = input.profiles.find((x) => x.id === link.profileId && x.active && x.resultKind === kind && x.clientId === clientId && (!x.adAccountId || x.adAccountId === campaign.accountId));
    if (p) return p;
  }
  // sem vínculo: modelo da conta, depois do cliente — só quando não há ambiguidade
  const candidates = input.profiles.filter((x) => x.active && x.clientId === clientId && x.resultKind === kind);
  const account = candidates.filter((x) => x.adAccountId === campaign.accountId);
  if (account.length === 1) return account[0];
  const client = candidates.filter((x) => x.adAccountId === null);
  return account.length === 0 && client.length === 1 ? client[0] : null;
}

export interface Evaluation {
  groups: Group[];
  // investimento em objetivos sem métrica de custo compatível (alcance, cliques…)
  other: Array<{ clientId: string; currency: string; spendYesterday: number; spend7d: number }>;
  accounts: Array<{ id: string; clientId: string; name: string; currency: string; yesterday: string; fresh: boolean; spendYesterday: number | null }>;
}

const sum = (days: Day[] | undefined, r: Range) => {
  let spend = 0, revenue = 0, hasRevenue = false;
  const m: Record<"conversations" | "leads" | "purchases", number | null> = { conversations: null, leads: null, purchases: null };
  for (const d of days ?? []) {
    if (d.date < r.since || d.date > r.until) continue;
    spend += d.spend;
    if (d.revenue !== null) { revenue += d.revenue; hasRevenue = true; }
    for (const k of ["conversations", "leads", "purchases"] as const) if (d[k] !== null) m[k] = (m[k] ?? 0) + d[k]!;
  }
  return { spend: Math.round(spend * 100) / 100, ...m, revenue: hasRevenue ? Math.round(revenue * 100) / 100 : null };
};

export function evaluate(input: Input, settings: Settings, now: Date): Evaluation {
  const byEntity = (days: Day[]) => { const map = new Map<string, Day[]>(); for (const d of days) (map.get(d.entityId) ?? map.set(d.entityId, []).get(d.entityId)!).push(d); return map; };
  const adSetDays = byEntity(input.adSetDays), accountDays = byEntity(input.accountDays);
  const accounts = new Map(input.accounts.map((a) => [a.id, a]));
  const campaigns = new Map(input.campaigns.map((c) => [c.id, c]));
  const clientName = new Map(input.clients.map((c) => [c.id, c.name]));
  const yesterday = new Map(input.accounts.map((a) => [a.id, yesterdayFor(a.timezone, now)]));
  const coverage = new Map(input.accounts.map((a) => [a.id, (accountDays.get(a.id) ?? []).reduce<string | null>((min, d) => (min === null || d.date < min ? d.date : min), null)]));

  interface Member { adSet: AdSetInfo; account: Account }
  const buckets = new Map<string, { clientId: string; currency: string; kind: ResultKind; profile: Profile | null; members: Member[]; campaignIds: Set<string> }>();
  const other = new Map<string, Evaluation["other"][number]>();
  const bucket = (clientId: string, currency: string, kind: ResultKind, profile: Profile | null) => {
    const key = `${clientId}:${profile?.id ?? "none"}:${kind}:${currency}`;
    return buckets.get(key) ?? buckets.set(key, { clientId, currency, kind, profile, members: [], campaignIds: new Set() }).get(key)!;
  };

  for (const adSet of input.adSets) {
    const account = accounts.get(adSet.accountId), campaign = campaigns.get(adSet.campaignId);
    if (!account || !campaign) continue;
    const res = resolveAdSetResult({ optimizationGoal: adSet.optimizationGoal, destinationType: adSet.destinationType, promotedCustomEvent: adSet.promotedEvent, campaignObjective: campaign.objective });
    const y = yesterday.get(account.id)!;
    if (res.status !== "MAPPED") {
      const d7 = sum(adSetDays.get(adSet.id), windowRange("d7", y).current).spend;
      if (d7 > 0) {
        const key = `${account.clientId}:${account.currency}`;
        const o = other.get(key) ?? other.set(key, { clientId: account.clientId, currency: account.currency, spendYesterday: 0, spend7d: 0 }).get(key)!;
        o.spend7d += d7; o.spendYesterday += sum(adSetDays.get(adSet.id), { since: y, until: y }).spend;
      }
      continue;
    }
    const delivered = (adSetDays.get(adSet.id) ?? []).some((d) => d.spend > 0);
    if (!delivered && campaign.status !== "ACTIVE") continue;
    const b = bucket(account.clientId, account.currency, res.kind, profileFor(input, campaign, account.clientId, res.kind));
    b.members.push({ adSet, account });
    b.campaignIds.add(campaign.id);
  }
  // modelo configurado sem nenhuma campanha correspondente continua visível
  for (const p of input.profiles.filter((x) => x.active)) {
    const account = input.accounts.find((a) => a.clientId === p.clientId && (!p.adAccountId || a.id === p.adAccountId));
    if (account && ![...buckets.values()].some((b) => b.profile?.id === p.id)) bucket(p.clientId, account.currency, p.resultKind, p);
  }

  const groups: Group[] = [...buckets.entries()].map(([key, b]) => {
    const p = b.profile;
    const tolerance = p?.tolerancePct ?? settings.tolerancePct, critical = p?.criticalPct ?? settings.criticalPct;
    const minimum = p?.minResults ?? settings.minResults[b.kind];
    const accountIds = b.members.length ? [...new Set(b.members.map((m) => m.account.id))]
      : input.accounts.filter((a) => a.clientId === b.clientId && a.currency === b.currency && (!p?.adAccountId || a.id === p.adAccountId)).map((a) => a.id);
    const stats = (range: (accountId: string) => Range): Stats => {
      let revenue: number | null = null, spend = 0;
      const units: ResultUnit[] = b.members.map(({ adSet, account }) => {
        const s = sum(adSetDays.get(adSet.id), range(account.id));
        spend += s.spend;
        if (s.revenue !== null) revenue = (revenue ?? 0) + s.revenue;
        return { resolution: { status: "MAPPED", kind: b.kind }, metrics: { spend: s.spend, conversationsStarted: s.conversations, leads: s.leads, purchases: s.purchases } };
      });
      const c = consolidateResultKind(units, b.kind);
      spend = Math.round(spend * 100) / 100;
      return {
        spend, results: c.withDataCount > 0 ? c.results : null, cost: c.costPerResult, partial: c.partial,
        revenue: b.kind === "PURCHASES" ? revenue : null, roas: b.kind === "PURCHASES" && revenue !== null && spend > 0 ? Math.round((revenue / spend) * 100) / 100 : null,
      };
    };
    const windows = Object.fromEntries(WINDOWS.map((w) => {
      const current = stats((id) => windowRange(w, yesterday.get(id)!).current);
      const covered = accountIds.every((id) => { const first = coverage.get(id); return !!first && first <= windowRange(w, yesterday.get(id)!).previous.since; });
      const previous = covered ? stats((id) => windowRange(w, yesterday.get(id)!).previous) : null;
      return [w, { current, previous, vsHistory: compareCost(current.cost, previous?.cost ?? null, tolerance, critical) }];
    })) as Group["windows"];

    const benchmark = marketBenchmark(input.benchmarks, p, b.currency, now);
    const d7 = windows.d7.current;
    const enough = d7.results !== null && d7.results >= minimum;
    let vsBenchmark = enough ? compareCost(d7.cost, benchmark?.value ?? null, tolerance, critical) : null;
    // hipótese não validada nunca classifica como crítico (nem gera alerta); crítico exige meta confirmada ou referência validada
    if (vsBenchmark?.classification === "CRITICAL" && benchmark?.hypothesis) vsBenchmark = { ...vsBenchmark, classification: "BELOW" };
    let vsGoal = enough ? compareCost(d7.cost, p?.goalCost ?? null, tolerance, critical) : null;
    if (enough && !vsGoal && p?.goalRoas && d7.roas !== null) {
      const badness = 1 - d7.roas / p.goalRoas;
      vsGoal = { reference: p.goalRoas, variationPct: Math.round((d7.roas / p.goalRoas - 1) * 1000) / 10, classification: classify(badness, tolerance, critical) };
    }
    if (!enough) for (const w of WINDOWS) if (w !== "d30" && w !== "mtd") windows[w].vsHistory = null;

    const stale = accountIds.some((id) => !isFresh(accounts.get(id)!, now, settings.maxDataAgeHours));
    const active = [...b.campaignIds].some((id) => campaigns.get(id)!.status === "ACTIVE");
    const spendWithoutResult = !stale && d7.results === 0 && d7.spend >= settings.noResultSpend;
    let classification: Classification, reason: string;
    const main = vsGoal ?? vsBenchmark;
    if (stale) [classification, reason] = ["STALE", "Sincronização incompleta ou atrasada."];
    else if (d7.spend === 0 && !active) [classification, reason] = ["NO_CAMPAIGN", "Sem investimento em 7 dias e nenhuma campanha ativa."];
    else if (!enough) [classification, reason] = ["INSUFFICIENT", d7.results === null ? "Sem resultado disponível em 7 dias." : `${d7.results} resultado(s) em 7 dias; mínimo ${minimum}.`];
    else if (!main) [classification, reason] = ["INSUFFICIENT", "Sem meta nem referência de mercado para comparar."];
    else {
      const target = vsGoal ? "meta do cliente" : benchmark?.hypothesis ? "referência inicial de planejamento (meta provisória)" : "referência de mercado";
      const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: b.currency });
      // meta por ROAS não é um custo
      const values = vsGoal && !p?.goalCost ? "" : `custo ${brl(d7.cost!)} vs `;
      const reference = vsGoal && !p?.goalCost ? "" : ` ${brl(main.reference)}`;
      [classification, reason] = [main.classification, `7 dias: ${values}${target}${reference} (${main.variationPct > 0 ? "+" : ""}${main.variationPct}%).`];
    }

    const yResults = windows.yesterday.current.results;
    return {
      key, clientId: b.clientId, clientName: clientName.get(b.clientId) ?? "Cliente", profileId: p?.id ?? null,
      label: p?.label ?? `${RESULT_LABEL[b.kind]} (sem modelo)`, kind: b.kind, currency: b.currency, niche: p?.nicheName ?? null, region: p?.region ?? null,
      accountIds, campaigns: [...b.campaignIds].map((id) => ({ id, name: campaigns.get(id)!.name })),
      windows, benchmark, goalCost: p?.goalCost ?? null, goalRoas: p?.goalRoas ?? null, goalSource: p?.goalSource ?? null,
      vsBenchmark, vsGoal, classification, reason, preliminary: yResults !== null && yResults < minimum, spendWithoutResult,
    };
  });

  return {
    groups: groups.sort((a, b) => a.clientName.localeCompare(b.clientName) || a.label.localeCompare(b.label)),
    other: [...other.values()],
    accounts: input.accounts.map((a) => {
      const y = yesterday.get(a.id)!, fresh = isFresh(a, now, settings.maxDataAgeHours);
      // total da conta vem do nível AD_ACCOUNT: nunca somar campanhas e conjuntos juntos
      return { id: a.id, clientId: a.clientId, name: a.name, currency: a.currency, yesterday: y, fresh, spendYesterday: fresh ? sum(accountDays.get(a.id), { since: y, until: y }).spend : null };
    }),
  };
}

export function summarize(e: Evaluation) {
  const clients = [...new Set(e.accounts.map((a) => a.clientId))];
  const byClient = clients.map((id) => ({ clientId: id, classification: worst(e.groups.filter((g) => g.clientId === id).map((g) => g.classification)) }));
  const counts = Object.fromEntries(Object.keys(CLASS_LABEL).map((k) => [k, byClient.filter((c) => c.classification === k).length])) as Record<Classification, number>;
  const spend: Record<string, number> = {};
  for (const a of e.accounts) if (a.spendYesterday !== null) spend[a.currency] = Math.round(((spend[a.currency] ?? 0) + a.spendYesterday) * 100) / 100;
  const compared = e.groups.filter((g) => (g.vsGoal ?? g.vsBenchmark) && g.classification !== "STALE").sort((a, b) => (a.vsGoal ?? a.vsBenchmark)!.variationPct - (b.vsGoal ?? b.vsBenchmark)!.variationPct);
  const costly = compared.filter((g) => g.kind !== "PURCHASES" || g.goalCost !== null || !g.vsGoal);
  return {
    monitored: clients.length, counts, spendYesterday: spend,
    staleAccounts: e.accounts.filter((a) => !a.fresh).map((a) => a.name),
    // um grupo fora do esperado nunca é apresentado como "melhor", nem um saudável como "pior"
    best: costly.find((g) => g.classification === "ABOVE" || g.classification === "WITHIN")?.key ?? null,
    worstGroup: [...costly].reverse().find((g) => g.classification === "BELOW" || g.classification === "CRITICAL")?.key ?? null,
    attention: e.groups.filter((g) => g.classification === "CRITICAL" || g.classification === "BELOW" || g.spendWithoutResult || g.classification === "STALE")
      .sort((a, b) => SEVERITY.indexOf(a.classification) - SEVERITY.indexOf(b.classification)).map((g) => g.key),
  };
}

export interface PerformanceAlert { type: "PERFORMANCE_CRITICAL" | "SPEND_WITHOUT_RESULT"; context_key: string; severity: "CRITICAL" | "WARNING"; message: string }
export function alertsFor(groups: Group[]): PerformanceAlert[] {
  return groups.flatMap((g): PerformanceAlert[] => {
    if (g.spendWithoutResult) return [{ type: "SPEND_WITHOUT_RESULT", context_key: g.key, severity: "CRITICAL", message: `${g.clientName} · ${g.label}: investimento de ${g.windows.d7.current.spend.toLocaleString("pt-BR", { style: "currency", currency: g.currency })} em 7 dias sem resultado.` }];
    if (g.classification === "CRITICAL") return [{ type: "PERFORMANCE_CRITICAL", context_key: g.key, severity: "CRITICAL", message: `${g.clientName} · ${g.label}: desempenho crítico. ${g.reason}` }];
    return [];
  });
}

export interface OwnBenchmark { niche: string; kind: ResultKind; currency: string; region: string | null; accounts: number; results: number; spend: number; cost: number; median: number; p25: number | null; p75: number | null }
// Agregado próprio (sem identificar clientes). Só existe com o mínimo de contas elegíveis; não substitui o mercado.
export function ownBenchmarks(groups: Group[], settings: Settings): OwnBenchmark[] {
  const map = new Map<string, Group[]>();
  for (const g of groups) {
    const s = g.windows.d30.current;
    if (!g.niche || g.classification === "STALE" || s.cost === null || (s.results ?? 0) < settings.minResults[g.kind]) continue;
    const key = [g.niche, g.kind, g.currency, g.region ?? ""].join("|");
    (map.get(key) ?? map.set(key, []).get(key)!).push(g);
  }
  return [...map.values()].flatMap((list): OwnBenchmark[] => {
    const accounts = new Set(list.flatMap((g) => g.accountIds)).size;
    if (accounts < settings.minAccountsOwnBenchmark || new Set(list.map((g) => g.clientId)).size < settings.minAccountsOwnBenchmark) return [];
    const costs = list.map((g) => g.windows.d30.current.cost!).sort((a, b) => a - b);
    const q = (p: number) => { const i = (costs.length - 1) * p, lo = Math.floor(i); return Math.round((costs[lo] + (costs[Math.ceil(i)] - costs[lo]) * (i - lo)) * 100) / 100; };
    const spend = list.reduce((t, g) => t + g.windows.d30.current.spend, 0), results = list.reduce((t, g) => t + g.windows.d30.current.results!, 0);
    return [{ niche: list[0].niche!, kind: list[0].kind, currency: list[0].currency, region: list[0].region, accounts, results,
      spend: Math.round(spend * 100) / 100, cost: Math.round((spend / results) * 100) / 100, median: q(0.5), p25: list.length >= 5 ? q(0.25) : null, p75: list.length >= 5 ? q(0.75) : null }];
  });
}
