import { requirePermission } from "@/lib/auth/require-permission";
import { all } from "@/lib/performance/load";
import { createClient } from "@/lib/supabase/server";
import type { ScenarioSet, Results, ScenarioKey } from "@/lib/growth/engine";
import type { Benchmark, Niche } from "@/lib/growth/benchmarks";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
const db = async () => (await createClient()) as any;

export interface SimulationRow {
  id: string; name: string; lead_id: string | null; niche: string | null; mode: string; engine_version: string;
  scenarios: ScenarioSet; results: Record<ScenarioKey, Results>; benchmark_snapshot: Benchmark[]; created_by: string; created_at: string; updated_at: string; duplicated_from: string | null;
  purpose: "CLIENT_DEMAND" | "B2B_ACQUISITION"; company_name: string | null; recommendations: string | null; revision: number; archived_at: string | null;
}
export interface RevisionRow { revision: number; name: string; created_at: string; engine_version: string; scenarios: ScenarioSet; results: Record<ScenarioKey, Results>; benchmark_snapshot: Benchmark[]; purpose: SimulationRow["purpose"]; company_name: string | null; recommendations: string | null; lead_id: string | null; niche: string | null; mode: string }

export async function listBenchmarks(includeArchived = false): Promise<Benchmark[]> {
  await requirePermission("growth");
  const client = await db();
  // em páginas: a API devolve no máximo 1000 linhas por consulta
  return all<Benchmark>(() => {
    const q = client.from("growth_benchmarks").select("*").order("niche").order("metric").order("id");
    return includeArchived ? q : q.is("archived_at", null);
  }, "referências");
}

export async function listNiches(includeInactive = false): Promise<Niche[]> {
  await requirePermission("growth");
  let q = (await db()).from("growth_niches").select("id, slug, name, category, synonyms, funnel_model, active").order("name").limit(1000);
  if (!includeInactive) q = q.eq("active", true);
  const { data } = await q;
  return (data ?? []) as Niche[];
}

export interface BenchmarkRevision { version: number; changed_at: string; data: Benchmark }
export async function listBenchmarkRevisions(benchmarkId: string): Promise<BenchmarkRevision[]> {
  await requirePermission("growth");
  const { data } = await (await db()).from("growth_benchmark_revisions").select("version, changed_at, data").eq("benchmark_id", benchmarkId).order("version", { ascending: false }).limit(50);
  return (data ?? []) as BenchmarkRevision[];
}

export async function listSimulations(): Promise<SimulationRow[]> {
  await requirePermission("growth");
  const { data } = await (await db()).from("growth_simulations").select("*").order("updated_at", { ascending: false }).limit(100);
  return (data ?? []) as SimulationRow[];
}

export async function listLeadOptions(): Promise<Array<{ id: string; name: string }>> {
  await requirePermission("growth");
  const { data } = await (await db()).from("leads").select("id, name").order("created_at", { ascending: false }).limit(200);
  return (data ?? []) as Array<{ id: string; name: string }>;
}

export async function listRevisions(simulationId: string): Promise<RevisionRow[]> {
  await requirePermission("growth");
  const { data } = await (await db()).from("growth_simulation_revisions").select("*").eq("simulation_id", simulationId).order("revision", { ascending: false });
  return (data ?? []) as RevisionRow[];
}

export interface LeadSimulationSummary { id: string; name: string; updatedAt: string; revision: number; archived: boolean; mode: string; target: number | null; investment: number | null; contracted: number | null; netResult: number | null }
export async function listLeadSimulations(leadId: string): Promise<LeadSimulationSummary[]> {
  await requirePermission("growth");
  const { data } = await (await db()).from("growth_simulations").select("id, name, updated_at, revision, archived_at, mode, scenarios, results").eq("lead_id", leadId).order("updated_at", { ascending: false }).limit(20);
  return ((data ?? []) as Array<Pick<SimulationRow, "id" | "name" | "updated_at" | "revision" | "archived_at" | "mode" | "scenarios" | "results">>).map((s) => ({
    id: s.id, name: s.name, updatedAt: s.updated_at, revision: s.revision, archived: !!s.archived_at, mode: s.mode,
    target: s.mode === "TARGET" ? s.scenarios.BASE.targetRevenue : null, investment: s.results.BASE.mediaInvestment, contracted: s.results.BASE.contractedRevenue, netResult: s.results.BASE.netResult,
  }));
}

export interface PublicConfigRow {
  enabled: boolean; niches: Array<{ key: string; label: string }>; texts: Record<string, string>; forward_mode: "NEVER" | "ON_CONTACT" | "ON_THRESHOLD"; forward_min_investment: string | null;
  capture_enabled: boolean; scheduling_enabled: boolean; notice_version: string; notice_text: string; promotional_option: boolean; variation_pct: string;
}
export async function getPublicConfig(): Promise<PublicConfigRow | null> {
  await requirePermission("growth.benchmarks");
  const { data } = await (await db()).from("growth_public_config").select("*").maybeSingle();
  return (data ?? null) as PublicConfigRow | null;
}
export interface CalcAnalytics {
  sessions: number; simulations_started: number; steps: Record<string, number>; simulations_completed: number; contacts_identified: number; reports_requested: number; schedule_clicks: number;
  leads_linked: number; meetings_confirmed: number; contracts_won: number; by_source: Array<{ source: string; sessions: number; completed: number; contacts: number; meetings: number; won: number }>;
}
export async function getCalcAnalytics(from: string, to: string): Promise<CalcAnalytics | null> {
  await requirePermission("growth.benchmarks");
  const { data, error } = await (await db()).rpc("calc_analytics", { p_from: from, p_to: to });
  return error ? null : (data as CalcAnalytics);
}
