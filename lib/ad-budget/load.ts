// Posições de verba por conta. Sessão do usuário (RLS) nas telas, service role no job; sempre filtra por organização.
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { all, chunks, loadSettings, type Db } from "@/lib/performance/load";
import { isFresh } from "@/lib/performance/engine";
import { DEFAULT_SETTINGS, position, type AccountInput, type Entry, type Position, type Settings, type Snapshot } from "@/lib/ad-budget/engine";

const MIN_HISTORY_DAYS = 31;

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do PostgREST mapeadas abaixo */
export const toSettings = (r: any): Settings => r ? {
  paymentMode: r.payment_mode, controlEnabled: r.control_enabled, windowDays: r.window_days, offWeekdays: r.off_weekdays ?? [],
  surchargePct: Number(r.surcharge_pct), reminderHours: r.reminder_hours,
} : DEFAULT_SETTINGS;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const toEntry = (r: any): Entry => ({ id: r.id, kind: r.kind, amount: Number(r.amount), occurredAt: new Date(r.occurred_at).toISOString(), createdAt: r.created_at, daySpendAtEntry: Number(r.day_spend_at_entry), note: r.note });

export async function loadPositions(db: Db, organizationId: string, now: Date, options: { clientId?: string } = {}): Promise<Array<Position & { entries: Entry[]; settings: Settings; apiSyncedAt: string | null }>> {
  const table = (name: string, columns: string, order: string) => () => db.from(name).select(columns).eq("organization_id", organizationId).order(order);
  const accounts = await all<any>(() => {
    const q = table("ad_accounts", "id, client_id, meta_account_id, name, currency, timezone, last_synced_at", "id")().not("client_id", "is", null).is("removed_at", null);
    return options.clientId ? q.eq("client_id", options.clientId) : q;
  }, "contas");
  if (!accounts.length) return [];
  const ids: string[] = accounts.map((a) => a.id);
  const inAccounts = async (name: string, columns: string, order: string) =>
    (await Promise.all(chunks(ids).map((part) => all<any>(() => table(name, columns, order)().in("ad_account_id", part), name)))).flat();

  const [clients, settingRows, snapshots, entryRows, maxAge] = await Promise.all([
    all<any>(() => table("clients", "id, trade_name", "id")().in("id", [...new Set(accounts.map((a) => a.client_id))]), "clientes"),
    inAccounts("ad_budget_settings", "*", "ad_account_id"),
    inAccounts("ad_budget_api_snapshots", "*", "ad_account_id"),
    inAccounts("ad_budget_entries", "*", "id"),
    loadSettings(db, organizationId).then((s) => s.maxDataAgeHours),
  ]);
  const entries = new Map<string, Entry[]>(ids.map((id) => [id, []]));
  for (const row of entryRows) entries.get(row.ad_account_id)?.push(toEntry(row));

  // o consumo é somado desde a leitura de saldo mais recente de cada conta
  let since = addDays(dateInTimezone("UTC", now), -MIN_HISTORY_DAYS);
  for (const list of entries.values()) {
    const last = list.filter((e) => e.kind === "BALANCE").map((e) => e.occurredAt).sort().pop();
    if (last && addDays(last.slice(0, 10), -1) < since) since = addDays(last.slice(0, 10), -1);
  }

  return Promise.all(accounts.map(async (a) => {
    const [metrics, sync] = await Promise.all([
      all<any>(() => table("ad_metrics_daily", "date, spend", "date")().eq("entity_type", "AD_ACCOUNT").eq("ad_account_id", a.id).gte("date", since), "gasto"),
      db.from("sync_log").select("status").eq("organization_id", organizationId).eq("ad_account_id", a.id).neq("status", "RUNNING").order("started_at", { ascending: false }).limit(1),
    ]);
    if (sync.error) throw new Error("Falha ao consultar sincronizações.");
    const spendByDate: Record<string, number> = {};
    for (const m of metrics) spendByDate[m.date] = (spendByDate[m.date] ?? 0) + Number(m.spend);
    const snap = snapshots.find((s) => s.ad_account_id === a.id);
    const snapshot: Snapshot | null = snap ? { isPrepay: snap.is_prepay, spendCap: num(snap.spend_cap), amountSpent: num(snap.amount_spent), amountDue: num(snap.amount_due), accountStatus: snap.account_status, syncedAt: snap.synced_at } : null;
    const settings = toSettings(settingRows.find((s) => s.ad_account_id === a.id));
    const list = entries.get(a.id)!;
    const account: AccountInput = {
      id: a.id, name: a.name, clientId: a.client_id, clientName: clients.find((c) => c.id === a.client_id)?.trade_name ?? "Cliente",
      currency: a.currency, platformId: a.meta_account_id, today: dateInTimezone(a.timezone, now),
      fresh: isFresh({ lastSyncedAt: a.last_synced_at, lastSyncStatus: sync.data?.[0]?.status ?? null, timezone: a.timezone } as never, now, maxAge),
      lastSyncedAt: a.last_synced_at, spendByDate, settings, snapshot, entries: list,
      localDate: (iso) => dateInTimezone(a.timezone, new Date(iso)),
    };
    // limite informado há muito tempo não é tratado como atual
    if (snapshot && now.getTime() - new Date(snapshot.syncedAt).getTime() > maxAge * 3_600_000) account.snapshot = { ...snapshot, spendCap: null };
    return { ...position(account), entries: list, settings, apiSyncedAt: snapshot?.syncedAt ?? null };
  }));
}
