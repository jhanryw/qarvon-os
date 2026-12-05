import packageJson from "@/package.json";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";

export interface RecentSyncRow {
  id: string;
  adAccountName: string;
  status: "RUNNING" | "SUCCESS" | "FAILED";
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

export interface DiagnosticsSnapshot {
  appVersion: string;
  databaseReachable: boolean;
  recentSyncs: RecentSyncRow[];
}

// Área de diagnóstico simples (CLAUDE.md "Central de configurações" §11):
// só o que já existe como dado real — nenhum agregador de logs novo,
// nenhuma infraestrutura de observabilidade (CLAUDE.md §13/§17). Os
// identificadores de correlação de falhas da Meta Marketing API
// (lib/meta-marketing/observability.ts) só existem no console do
// servidor/EasyPanel — não duplicados aqui para não criar uma segunda
// fonte de verdade de logs.
export async function getDiagnosticsSnapshot(): Promise<DiagnosticsSnapshot> {
  const { organizationId } = await getTenantContext();
  const supabase = await createClient();

  let databaseReachable = true;
  let recentSyncs: RecentSyncRow[] = [];

  const { data, error } = await supabase
    .from("sync_log")
    .select("id, status, started_at, finished_at, error, ad_accounts(name)")
    .eq("organization_id", organizationId)
    .order("started_at", { ascending: false })
    .limit(10);

  if (error) {
    databaseReachable = false;
  } else {
    recentSyncs = (data ?? []).map((row) => ({
      id: row.id,
      adAccountName: (row.ad_accounts as unknown as { name: string } | null)?.name ?? "(conta removida)",
      status: row.status as RecentSyncRow["status"],
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      error: row.error,
    }));
  }

  return {
    appVersion: packageJson.version,
    databaseReachable,
    recentSyncs,
  };
}
