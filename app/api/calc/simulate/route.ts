import { z } from "zod";
import { computeScenarios, ENGINE_VERSION } from "@/lib/growth/engine";
import { loadPublicConfig } from "@/lib/growth/public/config";
import { fail, mapRpcError, ok, readBody, rpc } from "@/lib/growth/public/http";
import { buildPublicScenarios, pickBenchmarks, publicInputSchema, usedBenchmarks } from "@/lib/growth/public/scenarios";
import { hashToken, TOKEN_RE } from "@/lib/growth/public/token";

const schema = z.object({ sessionToken: z.string().regex(TOKEN_RE), input: publicInputSchema }).strict();

// O visitante envia SOMENTE premissas. Cenários, resultados e referências são calculados aqui com o motor
// versionado e é isso que se persiste; nada calculado pelo navegador é aceito como autoridade.
export async function POST(request: Request) {
  const body = await readBody(request, "simulate", schema, 40);
  if ("res" in body) return body.res;
  const config = await loadPublicConfig();
  if (!config) return fail(404, "not_available");
  const niche = config.niches.find((n) => n.key === body.data.input.niche);
  if (!niche) return fail(400, "invalid_payload");
  const input = body.data.input;
  const scenarios = buildPublicScenarios(input, niche.label, config.variation_pct);
  const results = computeScenarios(scenarios);
  const used = usedBenchmarks(pickBenchmarks(config.benchmarks, niche.key, niche.label), input);
  const { error } = await rpc()("calc_save_simulation", {
    p_hash: hashToken(body.data.sessionToken), p_niche: niche.key, p_company: input.company, p_mode: input.mode, p_inputs: input, p_scenarios: scenarios, p_results: results,
    p_snapshot: used, p_engine: ENGINE_VERSION,
  });
  if (error) return mapRpcError(error);
  return ok({ scenarios, results, engineVersion: ENGINE_VERSION, variationPct: config.variation_pct,
    sources: used.map((b) => ({ metric: b.metric, value: b.value, confidence: b.confidence, sampleSize: b.sample_size, definition: b.metric_definition, origin: b.origin_class, period: b.period_start && b.period_end ? `${b.period_start} a ${b.period_end}` : b.reference_date })) });
}
