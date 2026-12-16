"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { computeScenarios, ENGINE_VERSION } from "@/lib/growth/engine";
import { simulationInputSchema, type SimulationInput } from "@/lib/growth/schema";
import { slugify } from "@/lib/growth/niches";
import { checkCompatibility, type OriginClass } from "@/lib/growth/compat";
import { benchmarkInputSchema, type BenchmarkInput } from "@/lib/growth/benchmarks";
import { buildImport, MAX_ROWS, parseImport } from "@/lib/growth/import";
import { listBenchmarkRevisions, listNiches } from "@/lib/growth/queries";

export interface GrowthResult { status: "success" | "error"; message?: string; id?: string }

const MESSAGES: Record<string, string> = {
  QARVON_FORBIDDEN: "Você não tem permissão para esta operação.",
  QARVON_NOT_FOUND: "Registro não encontrado.",
  QARVON_INVALID_INPUT: "Dados inválidos.",
  QARVON_ARCHIVED: "Simulação arquivada: restaure antes de editar.",
  QARVON_HAS_DEPENDENCIES: "Não é possível excluir: a simulação está arquivada? Ela não pode ter vínculo com lead, cópias derivadas nem relatório exportado.",
};
function fail(error: { message: string }): GrowthResult {
  const code = Object.keys(MESSAGES).find((c) => error.message?.includes(c));
  return { status: "error", message: code ? MESSAGES[code] : "Não foi possível concluir a operação." };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs novas fora de types/database.ts
const db = async () => (await createClient()) as any;

async function run(permission: "growth" | "growth.benchmarks", work: () => Promise<GrowthResult>): Promise<GrowthResult> {
  try {
    await requirePermission(permission);
    const r = await work();
    revalidatePath("/growth");
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: e.issues[0]?.message ?? "Dados inválidos." };
    console.error("growth: erro inesperado");
    return { status: "error", message: "Não foi possível concluir a operação." };
  }
}

// Os resultados são SEMPRE recalculados no servidor com o motor versionado; o cliente não os envia.
export async function saveSimulationAction(id: string | null, raw: SimulationInput) {
  return run("growth", async () => {
    const input = simulationInputSchema.parse(raw);
    const results = computeScenarios(input.scenarios);
    const base = input.scenarios.BASE;
    // compatibilidade de origem × finalidade validada no servidor (a interface só espelha a regra)
    if (input.benchmarkIds.length) {
      const { data: bms } = await (await db()).from("growth_benchmarks").select("id, origin_class, currency").in("id", input.benchmarkIds);
      for (const b of (bms ?? []) as Array<{ id: string; origin_class: OriginClass; currency: string }>) {
        const c = checkCompatibility(input.purpose, b);
        if (!c.ok) return { status: "error", message: c.reason };
      }
    }
    const { data, error } = await (await db()).rpc("save_growth_simulation", {
      p_id: id ? z.string().uuid().parse(id) : null, p_name: input.name, p_lead_id: input.leadId, p_niche: base.niche ?? null, p_sub_niche: base.subNiche ?? null,
      p_mode: base.mode, p_engine_version: ENGINE_VERSION, p_scenarios: input.scenarios, p_results: results, p_benchmark_ids: input.benchmarkIds,
      p_purpose: input.purpose, p_company: input.companyName, p_recommendations: input.recommendations,
    });
    return error ? fail(error) : { status: "success", id: data as string };
  });
}

export async function duplicateSimulationAction(id: string) {
  return run("growth", async () => {
    const { data, error } = await (await db()).rpc("duplicate_growth_simulation", { p_id: z.string().uuid().parse(id) });
    return error ? fail(error) : { status: "success", id: data as string };
  });
}

export async function saveBenchmarkAction(id: string | null, raw: BenchmarkInput) {
  return run("growth.benchmarks", async () => {
    const b = benchmarkInputSchema.parse(raw);
    const { data, error } = await (await db()).rpc("save_growth_benchmark_full", { p_id: id ? z.string().uuid().parse(id) : null, p: b });
    return error ? fail(error) : { status: "success", id: data as string };
  });
}

export async function archiveBenchmarkAction(id: string, archived: boolean) {
  return run("growth.benchmarks", async () => {
    const { error } = await (await db()).rpc("archive_growth_benchmark", { p_id: z.string().uuid().parse(id), p_archived: archived });
    return error ? fail(error) : { status: "success" };
  });
}

export async function archiveSimulationAction(id: string, archived: boolean) {
  return run("growth", async () => {
    const { error } = await (await db()).rpc("archive_growth_simulation", { p_id: z.string().uuid().parse(id), p_archived: archived });
    return error ? fail(error) : { status: "success" };
  });
}

// A confirmação é exigida pela interface; o banco só exclui simulação arquivada e sem dependências.
export async function deleteSimulationAction(id: string) {
  return run("growth", async () => {
    const { error } = await (await db()).rpc("delete_growth_simulation", { p_id: z.string().uuid().parse(id) });
    return error ? fail(error) : { status: "success" };
  });
}

export interface PublicConfigInput {
  enabled: boolean; niches: Array<{ key: string; label: string }>; texts: { title?: string; subtitle?: string; nextSteps?: string; closing?: string };
  forward_mode: "NEVER" | "ON_CONTACT" | "ON_THRESHOLD"; forward_min_investment: number | null; capture_enabled: boolean; scheduling_enabled: boolean;
  notice_version: string; notice_text: string; promotional_option: boolean; variation_pct: number;
}
const publicConfigSchema = z.object({
  enabled: z.boolean(),
  niches: z.array(z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/, "Chave do nicho inválida (minúsculas, números e hífen)."), label: z.string().trim().min(1).max(80) })).max(30),
  texts: z.object({ title: z.string().max(500).optional(), subtitle: z.string().max(500).optional(), nextSteps: z.string().max(500).optional(), closing: z.string().max(500).optional() }).strict(),
  forward_mode: z.enum(["NEVER", "ON_CONTACT", "ON_THRESHOLD"]), forward_min_investment: z.number().finite().min(0).nullable(),
  capture_enabled: z.boolean(), scheduling_enabled: z.boolean(), notice_version: z.string().trim().min(1).max(40), notice_text: z.string().max(1500),
  promotional_option: z.boolean(), variation_pct: z.number().min(0).max(0.5),
}).strict().refine((v) => v.forward_mode !== "ON_THRESHOLD" || v.forward_min_investment !== null, "Informe o investimento mínimo do critério de encaminhamento.");

export async function savePublicConfigAction(raw: PublicConfigInput) {
  return run("growth.benchmarks", async () => {
    const cfg = publicConfigSchema.parse(raw);
    const { error } = await (await db()).rpc("save_growth_public_config", { p: cfg });
    return error ? fail(error) : { status: "success" };
  });
}

export async function setBenchmarkPublicAction(id: string, approved: boolean) {
  return run("growth.benchmarks", async () => {
    const { error } = await (await db()).rpc("set_growth_benchmark_public", { p_id: z.string().uuid().parse(id), p_approved: approved });
    return error ? { status: "error", message: "Não foi possível: referência fictícia, de aquisição B2B da Qarvon, arquivada ou em outra moeda não pode ser pública." } as GrowthResult : { status: "success" } as GrowthResult;
  });
}

export interface ImportResult extends GrowthResult { total?: number; valid?: number; newNiches?: number; errors?: Array<{ line: number; error: string }> }

// commit=false só valida. Com qualquer linha inválida nada é gravado (importação atômica no banco).
export async function importBenchmarksAction(text: string, commit: boolean): Promise<ImportResult> {
  await requirePermission("growth.benchmarks");
  if (text.length > 900_000) return { status: "error", message: "Arquivo muito grande: divida em partes menores." };
  let records: Array<Record<string, unknown>>;
  try { records = parseImport(text); } catch { return { status: "error", message: "JSON inválido." }; }
  if (!records.length || records.length > MAX_ROWS) return { status: "error", message: `O arquivo deve ter de 1 a ${MAX_ROWS} linhas.` };
  const rows = buildImport(records, await listNiches(true));
  const errors = rows.filter((r) => r.error).map((r) => ({ line: r.line, error: r.error! }));
  const summary = { total: rows.length, valid: rows.length - errors.length, newNiches: new Set(rows.filter((r) => r.newNiche).map((r) => r.payload?.niche)).size, errors: errors.slice(0, 30) };
  if (!commit) return { status: "success", ...summary };
  if (errors.length) return { status: "error", message: "Corrija as linhas com erro antes de importar.", ...summary };
  const { data, error } = await (await db()).rpc("import_growth_benchmarks_batch", { p: rows.map((r) => r.payload) });
  if (error) return fail(error);
  revalidatePath("/growth");
  const d = data as { created: number; updated: number; unchanged: number };
  return { status: "success", ...summary, message: `${d.created} criada(s), ${d.updated} nova(s) versão(ões), ${d.unchanged} sem alteração. Nenhuma fica pública sem aprovação.` };
}

const nicheSchema = z.object({ name: z.string().trim().min(1, "Informe o nome do nicho.").max(120), category: z.string().trim().min(1, "Informe a categoria.").max(80), synonyms: z.array(z.string().trim().min(1).max(80)).max(20), funnel_model: z.enum(["GENERIC", "CLINIC", "LEGAL", "RETAIL", "QUOTE", "ECOMMERCE", "MEETING", "REALESTATE"]) });
export async function createNicheAction(raw: z.input<typeof nicheSchema>) {
  return run("growth.benchmarks", async () => {
    const n = nicheSchema.parse(raw);
    const { error } = await (await db()).rpc("save_growth_niche", { p_id: null, p: { ...n, slug: slugify(n.name) } });
    return error ? fail(error) : { status: "success" };
  });
}

export async function benchmarkHistoryAction(id: string) {
  return listBenchmarkRevisions(z.string().uuid().parse(id));
}
