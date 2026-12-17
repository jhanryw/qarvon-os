import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { kpiResponseSchema, type KpiResponse } from "@/lib/external-kpis/contract";

const SOURCE = "santtorini";

// types/database.ts ainda não conhece as tabelas external_kpi_* (migration 20270103100000).
interface KpiDb {
  from(table: string): {
    upsert(row: Record<string, unknown>, options: { onConflict: string; ignoreDuplicates?: boolean }): PromiseLike<{ error: unknown }>;
  };
}
const TIMEOUT_MS = 15_000;

export interface SyncOutcome { organizationId: string; processed: number; errorCode: string | null }

export function santtorinoConfig(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SANTTORINI_KPI_URL?.trim();
  const token = env.SANTTORINI_KPI_TOKEN?.trim();
  const organizationId = env.SANTTORINI_ORGANIZATION_ID?.trim();
  if (!url || !token || !organizationId) return null;
  if (!/^https:\/\//.test(url)) return null; // nunca em texto claro
  return { url, token, organizationId };
}

// Coleta o mês corrente (fuso informado) do ERP. Falha nunca derruba o cockpit da
// Qarvon: o último snapshot válido permanece e a defasagem é calculada na leitura.
export async function fetchKpis(url: string, token: string, from: string, to: string, fetchImpl: typeof fetch = fetch): Promise<KpiResponse> {
  const endpoint = new URL(url);
  endpoint.searchParams.set("from", from);
  endpoint.searchParams.set("to", to);
  const response = await fetchImpl(endpoint, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw Object.assign(new Error("http"), { code: response.status === 401 || response.status === 403 ? "ERP_AUTH" : response.status === 429 ? "ERP_RATE_LIMITED" : "ERP_HTTP_ERROR" });
  const parsed = kpiResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw Object.assign(new Error("schema"), { code: "ERP_INVALID_PAYLOAD" });
  return parsed.data;
}

export async function syncSanttorini(period: { from: string; to: string }, fetchImpl: typeof fetch = fetch): Promise<SyncOutcome[]> {
  const config = santtorinoConfig();
  if (!config) return [];
  const admin = createAdminClient() as unknown as KpiDb;
  const now = new Date().toISOString();
  let outcome: SyncOutcome;
  try {
    const data = await fetchKpis(config.url, config.token, period.from, period.to, fetchImpl);
    const { error } = await admin.from("external_kpi_snapshots").upsert(
      {
        organization_id: config.organizationId, source: SOURCE, snapshot_id: data.snapshot_id, generated_at: data.generated_at,
        period_from: data.period.from, period_to: data.period.to, currency: data.currency, timezone: data.timezone, metrics: data.metrics,
      },
      { onConflict: "organization_id,source,snapshot_id", ignoreDuplicates: true },
    );
    if (error) throw Object.assign(new Error("db"), { code: "DATABASE_ERROR" });
    outcome = { organizationId: config.organizationId, processed: data.metrics.length, errorCode: null };
  } catch (error) {
    const code = (error as { code?: string }).code;
    outcome = { organizationId: config.organizationId, processed: 0, errorCode: typeof code === "string" && /^[A-Z_]+$/.test(code) ? code : error instanceof Error && error.name === "TimeoutError" ? "ERP_TIMEOUT" : "ERP_UNREACHABLE" };
  }
  await admin.from("external_kpi_sync_state").upsert(
    { organization_id: config.organizationId, source: SOURCE, last_attempt_at: now, ...(outcome.errorCode ? {} : { last_success_at: now }), last_error_code: outcome.errorCode },
    { onConflict: "organization_id,source" },
  );
  return [outcome];
}
