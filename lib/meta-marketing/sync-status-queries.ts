import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { describeSync, type AccountSyncStatus } from "@/lib/meta-marketing/sync-status";

export type { AccountSyncStatus };

/** Sob a RLS da sessão: só contas e execuções da própria organização. */
export async function listSyncStatuses(): Promise<Record<string, AccountSyncStatus>> {
  const { organizationId } = await getTenantContext();
  const supabase = await createClient();
  const { data: accounts, error } = await supabase
    .from("ad_accounts")
    .select("id, sync_requested_at, last_synced_at, synced_since, synced_until")
    .eq("organization_id", organizationId)
    .is("removed_at", null);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar o estado da sincronização.", error);

  const entries = await Promise.all(
    accounts.map(async (account) => {
      const base = () => supabase.from("sync_log").select("*").eq("organization_id", organizationId).eq("ad_account_id", account.id);
      const [open, last] = await Promise.all([
        base().eq("status", "RUNNING"),
        base().neq("status", "RUNNING").order("started_at", { ascending: false }).limit(1),
      ]);
      if (open.error || last.error) throw new AppError("DATABASE_ERROR", "Falha ao consultar o estado da sincronização.", open.error ?? last.error);
      return [account.id, describeSync(account, [...open.data, ...last.data])] as const;
    }),
  );
  return Object.fromEntries(entries);
}
