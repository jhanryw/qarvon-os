// Escolha automática de referências e montagem das premissas/cenários. Puro: usado pela calculadora interna e pública.
// Nunca mistura definições: a taxa de conversão precisa ter a mesma base (lead, conversa, visita) do custo de entrada.
import { isUntouchedSeed, METRICS, type Benchmark, type BenchmarkMetric, type ConversionType } from "@/lib/growth/benchmarks";
import { checkCompatibility, type Purpose } from "@/lib/growth/compat";
import type { Assumptions, EntryUnit, ScenarioSet } from "@/lib/growth/engine";
import { normalize } from "@/lib/growth/niches";

export const STALE_DAYS = 365;
export const isStale = (b: Pick<Benchmark, "reference_date" | "reviewed_at">, today = new Date()) =>
  today.getTime() - new Date(b.reviewed_at ?? b.reference_date).getTime() > STALE_DAYS * 86_400_000;

const CONF = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
const rank = (b: Benchmark, platform: string | null) => [
  b.is_demo ? 0 : 1, b.is_preferred ? 1 : 0, isUntouchedSeed(b) ? 0 : 1, platform && b.platform && samePlatform(b.platform, platform) ? 1 : 0, b.is_approximation ? 0 : 1, CONF[b.confidence], b.sample_size ?? 0, Date.parse(b.reference_date),
];
export const samePlatform = (a: string, b: string) => normalize(a).replace(/\s*ads$/, "") === normalize(b).replace(/\s*ads$/, "");

export function best(all: Benchmark[], metric: BenchmarkMetric, platform: string | null, types?: Array<ConversionType | null>): Benchmark | null {
  const list = all.filter((b) => b.metric === metric && !b.archived_at
    && (!platform || !b.platform || samePlatform(b.platform, platform))
    && (!types || types.includes(b.conversion_type ?? null)));
  return list.sort((x, y) => {
    const a = rank(x, platform), b = rank(y, platform);
    const i = a.findIndex((v, idx) => v !== b[idx]);
    return i < 0 ? 0 : b[i] - a[i];
  })[0] ?? null;
}

export function forNiche(all: Benchmark[], names: string[], purpose: Purpose = "CLIENT_DEMAND"): Benchmark[] {
  const keys = names.map(normalize);
  return all.filter((b) => keys.includes(normalize(b.niche)) && !b.archived_at && checkCompatibility(purpose, b).ok);
}

export interface Picked { entry: EntryUnit; cost: Benchmark | null; rates: Benchmark[]; others: Benchmark[] }

const STAGE_METRICS = ["QUALIFICATION_RATE", "SCHEDULING_RATE", "SHOW_RATE", "CLOSE_RATE"] as const;
// Entradas possíveis, na ordem de preferência de cada tipo de funil.
const ENTRY: Record<EntryUnit, { metric: BenchmarkMetric; types: Array<ConversionType | null> }> = {
  LEAD: { metric: "CPL", types: ["LEAD", null] },
  CONVERSATION: { metric: "COST_PER_CONVERSATION", types: ["CONVERSATION", null] },
  VISIT: { metric: "CPC", types: ["VISIT", null] },
  PURCHASE: { metric: "CPA_PURCHASE", types: ["PURCHASE", null] },
};
const ORDER: Record<EntryUnit, EntryUnit[]> = {
  LEAD: ["LEAD", "CONVERSATION"], CONVERSATION: ["CONVERSATION", "LEAD"], VISIT: ["VISIT", "PURCHASE"], PURCHASE: ["PURCHASE", "VISIT"],
};

// Canais com custo de entrada cadastrado (WhatsApp, formulário, site) na plataforma.
export const availableEntries = (refs: Benchmark[], platform: string | null): EntryUnit[] =>
  (["CONVERSATION", "LEAD", "VISIT"] as const).filter((e) => best(refs, ENTRY[e].metric, platform, ENTRY[e].types));

// strict: canal escolhido pela pessoa; sem referência, não troca por outro.
export function pickFor(nicheRefs: Benchmark[], platform: string | null, preferred: EntryUnit, strict = false): Picked {
  let entry = preferred, cost: Benchmark | null = null;
  for (const e of strict ? [preferred] : ORDER[preferred]) {
    cost = best(nicheRefs, ENTRY[e].metric, platform, ENTRY[e].types);
    if (cost) { entry = e; break; }
  }
  const rateTypes: Array<ConversionType | null> = entry === "LEAD" ? ["LEAD", null] : [entry];
  let rates: Benchmark[] = [];
  if (entry === "VISIT") rates = [best(nicheRefs, "ECOMMERCE_CONVERSION", platform)].filter((b): b is Benchmark => !!b);
  else if (entry !== "PURCHASE") {
    const stages = entry === "LEAD" ? STAGE_METRICS.map((m) => best(nicheRefs, m, platform)) : [];
    const global = best(nicheRefs, "LEAD_TO_SALE", platform, rateTypes);
    rates = stages.length === 4 && stages.every(Boolean) ? (stages as Benchmark[]) : global ? [global] : (stages.filter(Boolean) as Benchmark[]);
  }
  const others = (["AVG_TICKET", "CONTRIBUTION_MARGIN", "CONVERSION_DAYS"] as const).map((m) => best(nicheRefs, m, platform)).filter((b): b is Benchmark => !!b);
  return { entry, cost, rates, others };
}

export const pickedList = (p: Picked) => [p.cost, ...p.rates, ...p.others].filter((b): b is Benchmark => !!b);

// Premissas de referência. Ticket, margem etc. informados pelo usuário sempre prevalecem (quem chama sobrescreve).
export function assumptionsFrom(p: Picked): Partial<Assumptions> {
  const out: Partial<Assumptions> = { entryUnit: p.entry, cpl: p.cost ? Number(p.cost.value) : null, qualificationRate: null, schedulingRate: null, showRate: null, closeRate: null, conversionRate: null };
  for (const b of [...p.rates, ...p.others]) {
    const field = METRICS[b.metric].field;
    if (field) Object.assign(out, { [field]: Number(b.value) });
  }
  if (p.entry === "PURCHASE") out.conversionRate = 1; // o custo já é por compra
  return out;
}

export const DEFAULT_VARIATION = 0.2;
const RATE_KEYS = ["qualificationRate", "schedulingRate", "showRate", "closeRate", "conversionRate"] as const;

// Conservador/otimista: faixa da referência quando existe e o valor não foi alterado; senão ±variação declarada. Ticket não varia.
export function scenariosFrom(base: Assumptions, refs: Benchmark[], variation = DEFAULT_VARIATION): ScenarioSet {
  const bound = (field: string, value: number, side: "value_low" | "value_high") => {
    const b = refs.find((r) => METRICS[r.metric].field === field && Math.abs(Number(r.value) - value) < 1e-9);
    return b && b[side] != null ? Number(b[side]) : null;
  };
  const shift = (good: boolean): Assumptions => {
    const a = { ...base };
    for (const k of RATE_KEYS) {
      const v = a[k];
      if (v == null || v === 1) continue;
      a[k] = bound(k, v, good ? "value_high" : "value_low") ?? Math.min(1, v * (good ? 1 + variation : 1 - variation));
    }
    const cost = (v: number) => bound("cpl", v, good ? "value_low" : "value_high") ?? v * (good ? 1 - variation : 1 + variation);
    if (a.cpl != null) a.cpl = cost(a.cpl);
    if (a.channels) a.channels = a.channels.map((c) => ({ ...c, cpl: c.cpl == null ? null : cost(c.cpl) }));
    return a;
  };
  return { CONSERVATIVE: shift(false), BASE: base, OPTIMISTIC: shift(true) };
}
