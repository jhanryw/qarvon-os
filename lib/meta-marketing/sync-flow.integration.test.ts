// @vitest-environment node
//
// Sincronização retomável da Meta contra um Postgres + PostgREST REAIS e DESCARTÁVEIS (nunca produção). Só a API da
// Meta é simulada. Pula sozinho sem E2E_PROXY_URL/E2E_SERVICE_KEY (use `bash supabase/tests/e2e/run.sh`).
// A interrupção REAL do processo (kill -9) está em supabase/tests/e2e/sync-crash.e2e.js.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { MetaApiError } from "@/lib/meta-marketing/errors";
import type { Database } from "@/types/database";

const URL_ = process.env.E2E_PROXY_URL;
const KEY = process.env.E2E_SERVICE_KEY;
const live = Boolean(URL_ && KEY);

const h = vi.hoisted(() => ({ client: null as unknown, metaFactory: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.client }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/meta-marketing/integration", () => ({ getMetaMarketingClientForOrganization: h.metaFactory }));

const ORG = "00000000-0000-0000-0000-000000000001";
const NOW = new Date(); // relógio real: o banco usa now()
const TZ = "America/Sao_Paulo";
const ctx = { organizationId: ORG, organizationTimezone: TZ };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Call = { kind: string; since?: string; until?: string; after?: string | null };
function daysBetween(since: string, until: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${since}T12:00:00Z`); d <= new Date(`${until}T12:00:00Z`); d = new Date(d.getTime() + 86_400_000)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// Meta simulada: campanhas em 3 páginas; 1 linha por dia nos níveis conta (gasto 10) e campanha (gasto 4).
function fakeMeta(opts: { calls?: Call[]; before?: (call: Call) => unknown } = {}) {
  const hit = async (call: Call) => { opts.calls?.push(call); await opts.before?.(call); };
  return {
    getEntityPage: async (_id: string, kind: string, after: string | null) => {
      await hit({ kind, after });
      if (kind !== "campaigns") return { data: [], after: null };
      const page = after ? Number(after) : 1;
      return { data: [{ id: `sync-c${page}`, name: `Campanha ${page}`, effective_status: "ACTIVE" }], after: page < 3 ? String(page + 1) : null };
    },
    getInsightsWindow: async (q: { level: string; since: string; until: string }) => {
      await hit({ kind: q.level, since: q.since, until: q.until });
      if (q.level !== "account" && q.level !== "campaign") return [];
      return daysBetween(q.since, q.until).map((d) => ({
        date_start: d, date_stop: d, account_currency: "BRL", spend: q.level === "account" ? "10.00" : "4.00", impressions: "100", clicks: "5",
        ...(q.level === "campaign" ? { campaign_id: "sync-c2" } : {}), actions: [{ action_type: "lead", value: "2" }],
      }));
    },
    getAccountFunding: async () => ({ amount_spent: "0", spend_cap: "0" }),
  };
}

describe.skipIf(!live)("sincronização retomável da Meta (banco real descartável)", () => {
  let db: ReturnType<typeof createClient<Database>>;
  let adAccountId: string;
  let sync: typeof import("@/lib/meta-marketing/sync");

  const account = async () => (await db.from("ad_accounts").select("*").eq("id", adAccountId).single()).data!;
  const metrics = async (type = "AD_ACCOUNT") => (await db.from("ad_metrics_daily").select("date, spend, leads").eq("ad_account_id", adAccountId).eq("entity_type", type).order("date").limit(2000)).data ?? [];
  const logs = async () => (await db.from("sync_log").select("*").eq("ad_account_id", adAccountId).order("started_at")).data ?? [];
  const run = async (id: string) => (await db.from("sync_log").select("*").eq("id", id).single()).data!;
  const skipWait = (id: string) => db.from("sync_log").update({ next_attempt_at: null }).eq("id", id);

  beforeAll(async () => {
    db = createClient<Database>(URL_!, KEY!, { auth: { persistSession: false } });
    h.client = db;
    sync = await import("@/lib/meta-marketing/sync");
    const { data: client } = await db.from("clients").insert({ organization_id: ORG, trade_name: "Cliente Sync" }).select("id").single();
    const { data: acc, error } = await db.from("ad_accounts").insert({ organization_id: ORG, client_id: client!.id, meta_account_id: "act_100", name: "Conta Sync", currency: "BRL", timezone: TZ, status: "ACTIVE" }).select("id").single();
    if (error) throw error;
    adAccountId = acc!.id;
  });
  beforeEach(async () => {
    for (const t of ["sync_log", "ad_metrics_daily", "ads", "ad_sets", "campaigns"] as const) await db.from(t).delete().eq("ad_account_id", adAccountId);
    await db.from("ad_accounts").update({ last_synced_at: null, sync_requested_at: null, synced_since: null, synced_until: null, auto_sync_enabled: true }).eq("id", adAccountId);
    h.metaFactory.mockReset().mockResolvedValue(fakeMeta());
  });
  afterEach(() => vi.unstubAllEnvs());

  it("pedido manual é gravado e o job o atende mesmo com tentativa recente; indicadores e estados são atualizados", async () => {
    await db.from("sync_log").insert({ organization_id: ORG, ad_account_id: adAccountId, status: "FAILED", finished_at: NOW.toISOString(), error: "x" });
    await db.from("ad_accounts").update({ last_synced_at: NOW.toISOString() }).eq("id", adAccountId);
    expect((await sync.listAllAdAccountsDueForSync(60)).some((d) => d.adAccount.id === adAccountId)).toBe(false);
    await sync.requestManualSync(adAccountId, ctx);
    expect((await sync.listAllAdAccountsDueForSync(60)).some((d) => d.adAccount.id === adAccountId)).toBe(true);

    process.env.META_MARKETING_SYNC_SECRET = "s";
    const { POST } = await import("@/app/api/jobs/meta-marketing-sync/route");
    const res = await POST(new Request("http://x/api/jobs/meta-marketing-sync", { method: "POST", headers: { authorization: "Bearer s" } }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.results.find((r: { adAccountId: string }) => r.adAccountId === adAccountId)).toMatchObject({ status: "SUCCESS" });

    const acc = await account();
    expect(acc.sync_requested_at).toBeNull();
    expect(acc.synced_until).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(NOW));
    const rows = await metrics();
    expect(rows).toHaveLength(29);
    const { data: agg } = await db.rpc("get_aggregated_metrics_for_entities", { p_organization_id: ORG, p_entity_type: "AD_ACCOUNT", p_entity_ids: [adAccountId], p_since: rows[0].date, p_until: rows.at(-1)!.date });
    expect(Number(agg![0].spend)).toBe(290);
    expect(await metrics("CAMPAIGN")).toHaveLength(29); // id interno resolvido no banco
    const last = (await logs()).at(-1)!;
    expect(last.chunks_completed).toBe(last.chunks_total);
  });

  it("paginação: cada página é gravada e o cursor fica salvo; reexecutar não duplica", async () => {
    const calls: Call[] = [];
    h.metaFactory.mockResolvedValue(fakeMeta({ calls }));
    expect((await sync.runIncrementalSync(adAccountId, ctx)).status).toBe("SUCCESS");
    expect(calls.filter((c) => c.kind === "campaigns").map((c) => c.after)).toEqual([null, "2", "3"]);
    const first = await metrics();
    await sync.runIncrementalSync(adAccountId, ctx);
    expect(await metrics()).toEqual(first);
    expect((await db.from("campaigns").select("id").eq("ad_account_id", adAccountId)).data).toHaveLength(3);
  });

  it("concorrência: três pedidos viram um trabalho e só um processo o executa", async () => {
    const queued = await Promise.all([1, 2, 3].map(() => sync.enqueueSync(adAccountId, "INCREMENTAL", ctx)));
    expect(new Set(queued.map((q) => q.id)).size).toBe(1);
    h.metaFactory.mockResolvedValue(fakeMeta({ before: () => sleep(20) }));
    const results = await Promise.all([1, 2, 3].map(() => sync.processRun(queued[0].id)));
    expect(results.filter((r) => r.claimed)).toHaveLength(1);
    expect((await logs()).map((l) => l.status)).toEqual(["SUCCESS"]);
  });

  it("histórico e incremental da mesma conta nunca executam ao mesmo tempo", async () => {
    const inc = await sync.enqueueSync(adAccountId, "INCREMENTAL", ctx);
    const hist = await sync.enqueueSync(adAccountId, "HISTORICAL", ctx, { months: 2 });
    const [a] = (await db.rpc("meta_sync_claim" as never, { p_run: inc.id, p_lease_seconds: 60 } as never)).data as unknown as Array<{ lease_token: string }>;
    expect(a.lease_token).toBeTruthy();
    expect((await sync.processRun(hist.id)).claimed).toBe(false);
  });

  it("processo morto com a reserva: nada roda até ela vencer; depois retoma do último lote, sem refazer os anteriores; o processo antigo não grava", async () => {
    const calls: Call[] = [];
    let die = false;
    h.metaFactory.mockResolvedValue(fakeMeta({ calls, before: (c) => { if (die && c.kind === "ad") throw new Error("morreu"); } }));
    const job = await sync.enqueueSync(adAccountId, "INCREMENTAL", ctx);
    die = true;
    await sync.processRun(job.id); // grava até o primeiro lote de anúncios e fica em nova tentativa
    die = false;
    const before = await run(job.id);
    expect(before.chunks_completed).toBeGreaterThan(3);
    // simula a morte com a reserva na mão
    await skipWait(job.id);
    const [dead] = (await db.rpc("meta_sync_claim" as never, { p_run: job.id, p_lease_seconds: 60 } as never)).data as unknown as Array<{ lease_token: string }>;
    await expect(sync.runIncrementalSync(adAccountId, ctx)).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    await db.from("sync_log").update({ lease_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);

    const doneBefore = calls.filter((c) => c.kind !== "ad" && c.since).map((c) => `${c.kind}:${c.since}`);
    calls.length = 0;
    const done = await sync.runIncrementalSync(adAccountId, ctx);
    expect(done.status).toBe("SUCCESS");
    expect(done.id).toBe(job.id);
    expect(calls.map((c) => `${c.kind}:${c.since}`).filter((k) => doneBefore.includes(k))).toEqual([]); // não refez
    const zombie = await db.rpc("meta_sync_commit" as never, {
      p_run: job.id, p_token: dead.lease_token, p_entity: "metrics", p_rows: [{ entity_type: "AD_ACCOUNT", date: "2020-01-01", currency: "BRL", spend: 999 }],
      p_state: null, p_completed: null, p_total: null, p_synced_since: null, p_synced_until: null, p_lease_seconds: 60,
    } as never);
    expect(zombie.data).toBe(false);
    const rows = await metrics();
    expect(rows.some((r) => r.date === "2020-01-01")).toBe(false);
    expect(rows.map((r) => r.date)).toEqual(daysBetween(rows[0].date, rows.at(-1)!.date));
  });

  it("heartbeat: lote mais longo que a reserva continua com o dono enquanto avança", async () => {
    vi.stubEnv("META_SYNC_LEASE_SECONDS", "2");
    let slow = true;
    h.metaFactory.mockResolvedValue(fakeMeta({ before: async (c) => { if (slow && c.kind === "account") { slow = false; await sleep(4500); } } }));
    const job = await sync.enqueueSync(adAccountId, "INCREMENTAL", ctx);
    const running = sync.processRun(job.id);
    await sleep(3500); // além da validade original
    expect((await sync.processRun(job.id)).claimed).toBe(false);
    expect((await running).run!.status).toBe("SUCCESS");
  }, 20_000);

  it("orçamento de tempo esgotado: encerra a execução sem erro e a próxima continua", async () => {
    const calls: Call[] = [];
    h.metaFactory.mockResolvedValue(fakeMeta({ calls, before: () => sleep(5) }));
    const job = await sync.enqueueSync(adAccountId, "HISTORICAL", ctx, { months: 12 });
    let slices = 0;
    let status = "RUNNING";
    for (; status === "RUNNING" && slices < 40; slices++) status = (await sync.processRun(job.id, { deadline: Date.now() + 700 })).run!.status;
    expect(status).toBe("SUCCESS");
    expect(slices).toBeGreaterThan(1);
    const rows = await metrics();
    expect(rows).toHaveLength(12 * 31 + 1);
    expect(new Set(rows.map((r) => r.date)).size).toBe(rows.length);
    const windows = calls.filter((c) => c.since).map((c) => `${c.kind}:${c.since}`);
    expect(new Set(windows).size).toBe(windows.length); // nenhum lote repetido
    const last = await run(job.id);
    expect(last.chunks_completed).toBe(last.chunks_total);
  }, 60_000);

  it("tempo esgotado numa consulta: o lote é dividido (e a divisão fica gravada)", async () => {
    const calls: Call[] = [];
    h.metaFactory.mockResolvedValue(fakeMeta({ calls, before: (c) => {
      if (c.kind === "account" && daysBetween(c.since!, c.until!).length > 4) throw Object.assign(new Error("x"), { name: "AbortError" });
    } }));
    expect((await sync.runIncrementalSync(adAccountId, ctx)).status).toBe("SUCCESS");
    expect(await metrics()).toHaveLength(29);
  });

  it("limite de requisições: aguarda nova tentativa com motivo, sem avançar o período; depois conclui", async () => {
    let limited = true;
    h.metaFactory.mockResolvedValue(fakeMeta({ before: (c) => { if (limited && c.kind === "campaign") throw new MetaApiError(400, { message: "User request limit reached", code: 17 }, "x"); } }));
    const first = await sync.runIncrementalSync(adAccountId, ctx);
    expect(first.status).toBe("RUNNING");
    expect(first.last_error).toMatch(/Limite de requisições/);
    expect(Date.parse(first.next_attempt_at!) - Date.now()).toBeGreaterThan(10 * 60_000);
    expect((await account()).last_synced_at).toBeNull();
    expect((await account()).synced_until).toBeNull();
    expect((await sync.processRun(first.id)).claimed).toBe(false); // respeita a espera
    limited = false;
    expect((await sync.runIncrementalSync(adAccountId, ctx)).status).toBe("SUCCESS"); // pedido manual antecipa
  });

  it("falha persistente num lote: os demais são gravados, termina parcial e não marca o período como completo", async () => {
    h.metaFactory.mockResolvedValue(fakeMeta({ before: (c) => { if (c.kind === "campaign") throw new MetaApiError(500, null, "boom"); } }));
    const job = await sync.enqueueSync(adAccountId, "INCREMENTAL", ctx);
    let row = await run(job.id);
    for (let i = 0; i < 20 && row.status === "RUNNING"; i++) {
      await skipWait(job.id);
      row = (await sync.processRun(job.id)).run!;
    }
    expect(row.status).toBe("FAILED");
    expect(row.error).toMatch(/intervalo\(s\) falharam/);
    expect(await metrics()).toHaveLength(29);
    const acc = await account();
    expect(acc.last_synced_at).toBeNull();
    expect(acc.synced_until).toBeNull();
  });

  it("token inválido encerra na hora, com motivo", async () => {
    h.metaFactory.mockResolvedValue(fakeMeta({ before: () => { throw new MetaApiError(401, { message: "expired", code: 190 }, "x"); } }));
    const r = await sync.runIncrementalSync(adAccountId, ctx);
    expect(r.status).toBe("FAILED");
    expect(r.error).toMatch(/Token/);
  });

  it("pedido feito durante a execução não se perde", async () => {
    let asked = false;
    h.metaFactory.mockResolvedValue(fakeMeta({ before: async () => { if (!asked) { asked = true; await sleep(30); await sync.requestManualSync(adAccountId, ctx); } } }));
    await sync.runIncrementalSync(adAccountId, ctx);
    expect((await account()).sync_requested_at).not.toBeNull();
  });

  it("outra organização não enfileira nem lê a conta", async () => {
    await expect(sync.enqueueSync(adAccountId, "INCREMENTAL", { organizationId: "00000000-0000-4000-8000-0000000000ff", organizationTimezone: TZ })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await logs()).toEqual([]);
  });
});
