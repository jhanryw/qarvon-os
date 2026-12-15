import { z } from "zod";
import { emptyAssumptions, type Assumptions, type ScenarioSet } from "@/lib/growth/engine";
import { METRICS, type Benchmark, type BenchmarkMetric } from "@/lib/growth/benchmarks";
import { assumptionsSchema } from "@/lib/growth/schema";

// Entrada pública: subconjunto das premissas do motor + nicho/empresa. Validação de servidor estrita.
export const publicInputSchema = assumptionsSchema.pick({
  mode: true, mediaInvestment: true, targetRevenue: true, targetKind: true, currentRevenue: true, avgTicket: true, capacitySales: true, contributionMargin: true,
  cpl: true, qualificationRate: true, schedulingRate: true, showRate: true, closeRate: true, conversionDays: true,
}).extend({ niche: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/), company: z.string().trim().max(160).nullable() }).strict();
export type PublicInput = z.infer<typeof publicInputSchema>;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const RATES = ["qualificationRate", "schedulingRate", "showRate", "closeRate"] as const;

// Conservador/Otimista = Base ± variação PERCENTUAL EXPLÍCITA (configurada e exibida ao visitante). Não há fator oculto.
export function buildPublicScenarios(i: PublicInput, nicheLabel: string, variation: number): ScenarioSet {
  const { niche: _n, company: _c, ...rest } = i; void _n; void _c;
  const base: Assumptions = { ...emptyAssumptions(i.mode), ...rest, niche: nicheLabel, subNiche: null, agencyFee: null, extraCommercialCosts: null, realizedShare: null, receivedShare: null };
  const shift = (sign: 1 | -1): Assumptions => {
    const a = { ...base };
    for (const k of RATES) if (a[k] !== null) a[k] = clamp(a[k] * (1 + sign * variation));
    if (a.cpl !== null) a.cpl = a.cpl * (1 - sign * variation);
    if (a.avgTicket !== null) a.avgTicket = a.avgTicket * (1 + sign * variation);
    return a;
  };
  return { CONSERVATIVE: shift(-1), BASE: base, OPTIMISTIC: shift(1) };
}

const CONF = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
// Melhor referência APROVADA por métrica para o nicho: maior confiança, maior amostra, mais recente.
export function pickBenchmarks(all: Benchmark[], nicheKey: string, nicheLabel: string): Partial<Record<BenchmarkMetric, Benchmark>> {
  const norm = (s: string) => s.trim().toLowerCase();
  const out: Partial<Record<BenchmarkMetric, Benchmark>> = {};
  for (const b of all.filter((x) => [norm(nicheKey), norm(nicheLabel)].includes(norm(x.niche)))) {
    const cur = out[b.metric];
    const better = !cur || CONF[b.confidence] > CONF[cur.confidence] || (CONF[b.confidence] === CONF[cur.confidence] && ((b.sample_size ?? 0) > (cur.sample_size ?? 0) || ((b.sample_size ?? 0) === (cur.sample_size ?? 0) && b.reference_date > cur.reference_date)));
    if (better) out[b.metric] = b;
  }
  return out;
}

// Só entra no snapshot a referência cujo valor o visitante manteve; valor alterado = premissa manual dele.
export function usedBenchmarks(picked: Partial<Record<BenchmarkMetric, Benchmark>>, i: PublicInput): Benchmark[] {
  return (Object.keys(picked) as BenchmarkMetric[]).filter((m) => {
    const v = i[METRICS[m].field as keyof PublicInput];
    return typeof v === "number" && Math.abs(v - Number(picked[m]!.value)) < 1e-9;
  }).map((m) => picked[m]!);
}
