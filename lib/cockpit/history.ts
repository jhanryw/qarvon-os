import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CockpitSnapshot, IndicatorStatus, Unit } from "@/lib/cockpit/types";

interface Db {
  from(t: string): {
    upsert(rows: unknown[], o: { onConflict: string }): PromiseLike<{ error: { message?: string } | null }>;
    select(c: string): { eq(c: string, v: string): { gte(c: string, v: string): { order(c: string, o: { ascending: boolean }): PromiseLike<{ data: HistoryRow[] | null; error: unknown }> } } };
  };
}
export interface HistoryRow { snapshot_date: string; indicator_key: string; label: string; value: number | null; unit: Unit; status: IndicatorStatus }

// Fotografia do dia (idempotente: reabrir o cockpit no mesmo dia atualiza, não duplica).
// Falhar aqui nunca derruba o cockpit. Indicadores sem dado gravam valor nulo, nunca zero.
export function snapshotRows(snapshot: CockpitSnapshot, organizationId: string) {
  return snapshot.sections.flatMap((s) => s.indicators).map((i) => ({
    organization_id: organizationId, snapshot_date: snapshot.today, period_key: `${snapshot.period.from}_${snapshot.period.to}`,
    indicator_key: i.key, label: i.label, value: i.status === "UNAVAILABLE" ? null : i.value, unit: i.unit, status: i.status, source: i.source, definition: i.definition,
  }));
}
export async function saveCockpitSnapshot(snapshot: CockpitSnapshot, organizationId: string): Promise<boolean> {
  try {
    const db = (await createClient()) as unknown as Db;
    const { error } = await db.from("cockpit_indicator_snapshots").upsert(snapshotRows(snapshot, organizationId), { onConflict: "organization_id,snapshot_date,period_key,indicator_key" });
    return !error;
  } catch { return false; }
}

// Série dos últimos dias para o período corrente (mesmo período = comparável).
export async function getIndicatorHistory(snapshot: CockpitSnapshot, organizationId: string, days = 30): Promise<HistoryRow[] | null> {
  try {
    const db = (await createClient()) as unknown as Db;
    const since = new Date(Date.parse(`${snapshot.today}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
    const { data, error } = await db.from("cockpit_indicator_snapshots").select("snapshot_date, indicator_key, label, value, unit, status").eq("organization_id", organizationId).gte("snapshot_date", since).order("snapshot_date", { ascending: true });
    return error ? null : data ?? [];
  } catch { return null; }
}
