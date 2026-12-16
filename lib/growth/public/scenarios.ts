import { z } from "zod";
import { emptyAssumptions, type Assumptions, type ScenarioSet } from "@/lib/growth/engine";
import { METRICS, type Benchmark, type BenchmarkMetric } from "@/lib/growth/benchmarks";
import { assumptionsSchema } from "@/lib/growth/schema";
import { forNiche, pickedList, pickFor } from "@/lib/growth/select";

// Entrada pública: subconjunto das premissas do motor + nicho/empresa. Validação de servidor estrita.
export const publicInputSchema = assumptionsSchema.pick({
  mode: true, mediaInvestment: true, targetRevenue: true, targetKind: true, currentRevenue: true, avgTicket: true, capacitySales: true, contributionMargin: true,
  cpl: true, conversionRate: true, qualificationRate: true, schedulingRate: true, showRate: true, closeRate: true, conversionDays: true,
}).extend({ niche: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/), company: z.string().trim().max(160).nullable() }).strict();
export type PublicInput = z.infer<typeof publicInputSchema>;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const RATES = ["qualificationRate", "schedulingRate", "showRate", "closeRate", "conversionRate"] as const;

// Conservador/Otimista = Base ± variação PERCENTUAL EXPLÍCITA (configurada e exibida ao visitante). Não há fator oculto.
export function buildPublicScenarios(i: PublicInput, nicheLabel: string, variation: number): ScenarioSet {
  const { niche: _n, company: _c, ...rest } = i; void _n; void _c;
  const base: Assumptions = { ...emptyAssumptions(i.mode), ...rest, niche: nicheLabel, subNiche: null, agencyFee: null, extraCommercialCosts: null, realizedShare: null, receivedShare: null };
  const shift = (sign: 1 | -1): Assumptions => {
    const a = { ...base };
    for (const k of RATES) if (a[k] != null) a[k] = clamp(a[k]! * (1 + sign * variation));
    if (a.cpl !== null) a.cpl = a.cpl * (1 - sign * variation);
    if (a.avgTicket !== null) a.avgTicket = a.avgTicket * (1 + sign * variation);
    return a;
  };
  return { CONSERVATIVE: shift(-1), BASE: base, OPTIMISTIC: shift(1) };
}

// Mesma seleção da calculadora interna (lib/growth/select): referências APROVADAS, sem misturar definições.
export function pickBenchmarks(all: Benchmark[], nicheKey: string, nicheLabel: string): Partial<Record<BenchmarkMetric, Benchmark>> {
  const picked = pickFor(forNiche(all, [nicheKey, nicheLabel]), "Meta", "LEAD");
  return Object.fromEntries(pickedList(picked).map((b) => [b.metric, b]));
}

// Só entra no snapshot a referência cujo valor o visitante manteve; valor alterado = premissa manual dele.
export function usedBenchmarks(picked: Partial<Record<BenchmarkMetric, Benchmark>>, i: PublicInput): Benchmark[] {
  return (Object.keys(picked) as BenchmarkMetric[]).filter((m) => {
    const field = METRICS[m].field;
    const v = field ? i[field as keyof PublicInput] : undefined;
    return typeof v === "number" && Math.abs(v - Number(picked[m]!.value)) < 1e-9;
  }).map((m) => picked[m]!);
}
