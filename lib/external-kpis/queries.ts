import "server-only";
import { createClient } from "@/lib/supabase/server";
import { freshness, type Freshness } from "@/lib/external-kpis/contract";

interface Row { snapshot_id: string; generated_at: string; period_from: string; period_to: string; currency: string; metrics: Array<{ key: string; value: number | null; unit: string; reliability: string; note?: string | null }> }
interface State { last_attempt_at: string | null; last_success_at: string | null; last_error_code: string | null }

export interface ExternalKpiView { status: "ERROR" | "NO_ACCESS_OR_MISSING" | "NEVER" | Freshness; snapshot: Row | null; state: State | null }

// Último snapshot válido + estado da coleta. "Erro de consulta" (ex.: migration/RLS) nunca vira "sem dados".
export async function getSanttoriniView(): Promise<ExternalKpiView> {
  const db = (await createClient()) as unknown as {
    from(t: string): { select(c: string): { eq(c: string, v: string): { order(c: string, o: { ascending: boolean }): { limit(n: number): PromiseLike<{ data: Row[] | null; error: unknown }> }; maybeSingle(): PromiseLike<{ data: State | null; error: unknown }> } } };
  };
  const [snap, state] = await Promise.all([
    db.from("external_kpi_snapshots").select("snapshot_id, generated_at, period_from, period_to, currency, metrics").eq("source", "santtorini").order("generated_at", { ascending: false }).limit(1),
    db.from("external_kpi_sync_state").select("last_attempt_at, last_success_at, last_error_code").eq("source", "santtorini").maybeSingle(),
  ]);
  if (snap.error || state.error) return { status: "ERROR", snapshot: null, state: null };
  const snapshot = snap.data?.[0] ?? null;
  const f = freshness(snapshot?.generated_at ?? null);
  return { status: snapshot ? f : "NEVER", snapshot, state: state.data };
}
