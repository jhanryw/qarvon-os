// @vitest-environment node
//
// Fluxo completo da sincronização manual da Meta contra um Postgres + PostgREST REAIS e DESCARTÁVEIS (nunca produção):
// solicitação manual → persistida no banco → processamento inicial interrompido → recuperação pelo job (rota real) →
// sincronização → indicadores. Só a API da Meta é simulada. Pula sozinho sem E2E_PROXY_URL/E2E_SERVICE_KEY
// (use `bash supabase/tests/e2e/run.sh`, que sobe o ambiente e define as variáveis).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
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
const NOW = new Date(); // relógio real: o banco usa now(); os asserts de data são relativos a hoje no fuso da organização
const TZ = "America/Sao_Paulo";
const ctx = { organizationId: ORG, organizationTimezone: TZ };

type Insight = { level: string; since: string; until: string };
function daysBetween(since: string, until: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${since}T12:00:00Z`); d <= new Date(`${until}T12:00:00Z`); d = new Date(d.getTime() + 86_400_000)) out.push(d.toISOString().slice(0, 10));
  return out;
}
// Meta simulada: um registro por dia no nível da conta (gasto 10, 2 leads); demais níveis vazios. `failLevels` simula falha parcial.
function fakeMeta(opts: { failLevels?: string[]; calls?: Insight[] } = {}) {
  return {
    listCampaigns: async () => [], listAdSets: async () => [], listAds: async () => [],
    getAccountFunding: async () => ({ amount_spent: "0", spend_cap: "0", funding_source_details: null }),
    getInsights: async (q: Insight & { adAccountMetaId: string }) => {
      opts.calls?.push({ level: q.level, since: q.since, until: q.until });
      if (opts.failLevels?.includes(q.level)) throw new Error("Meta indisponível (simulado)");
      if (q.level !== "account") return [];
      return daysBetween(q.since, q.until).map((d) => ({ date_start: d, account_currency: "BRL", spend: "10.00", impressions: "100", clicks: "5", actions: [{ action_type: "lead", value: "2" }] }));
    },
  };
}

describe.skipIf(!live)("fluxo de sincronização manual da Meta (banco real descartável)", () => {
  let db: ReturnType<typeof createClient<Database>>;
  let adAccountId: string;
  let sync: typeof import("@/lib/meta-marketing/sync");

  const account = async () => (await db.from("ad_accounts").select("*").eq("id", adAccountId).single()).data!;
  const metricRows = async () => (await db.from("ad_metrics_daily").select("date, spend, leads").eq("ad_account_id", adAccountId).eq("entity_type", "AD_ACCOUNT").order("date")).data ?? [];
  const logs = async () => (await db.from("sync_log").select("*").eq("ad_account_id", adAccountId).order("started_at")).data ?? [];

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
    await db.from("sync_log").delete().eq("ad_account_id", adAccountId);
    await db.from("ad_metrics_daily").delete().eq("ad_account_id", adAccountId);
    await db.from("ad_accounts").update({ last_synced_at: null, sync_requested_at: null, auto_sync_enabled: true }).eq("id", adAccountId);
    h.metaFactory.mockReset().mockResolvedValue(fakeMeta());
  });
  afterAll(() => undefined);

  it("solicitação manual é gravada no banco e sobrevive a uma interrupção antes do processamento", async () => {
    await sync.requestManualSync(adAccountId, ctx);
    expect((await account()).sync_requested_at).not.toBeNull();
    expect(await logs()).toHaveLength(0); // "processo morreu" antes de iniciar: nada rodou
  });

  it("job recupera a solicitação pendente mesmo com tentativa recente (fura a espera do intervalo) e atualiza os indicadores", async () => {
    // tentativa recente com falha: sem solicitação, a conta esperaria o intervalo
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
    expect(acc.sync_requested_at).toBeNull(); // baixada ao concluir
    const rows = await metricRows();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => Number(r.spend) === 10 && r.leads === 2)).toBe(true);
    // indicadores agregados (mesma RPC usada pelas telas)
    const { data: agg } = await db.rpc("get_aggregated_metrics_for_entities", { p_organization_id: ORG, p_entity_type: "AD_ACCOUNT", p_entity_ids: [adAccountId], p_since: rows[0].date, p_until: rows.at(-1)!.date });
    expect(Number(agg![0].spend)).toBe(rows.length * 10);
  });

  it("reexecução não duplica (upsert idempotente) e o estado fica em sync_log", async () => {
    await sync.runIncrementalSync(adAccountId, ctx);
    const first = await metricRows();
    await sync.runIncrementalSync(adAccountId, ctx);
    const second = await metricRows();
    expect(second.length).toBe(first.length);
    const l = await logs();
    expect(l.map((x) => x.status)).toEqual(["SUCCESS", "SUCCESS"]);
    expect(l.every((x) => x.finished_at)).toBe(true);
  });

  it("concorrência: duas execuções simultâneas → só uma inicia; a outra recebe SYNC_ALREADY_RUNNING", async () => {
    const results = await Promise.allSettled([sync.startSync(adAccountId, ctx), sync.startSync(adAccountId, ctx), sync.startSync(adAccountId, ctx)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((x) => x.status === "rejected")) expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    expect((await logs()).filter((x) => x.status === "RUNNING")).toHaveLength(1);
  });

  it("morte do processo DEPOIS de iniciar: solicitação continua pendente; lock velho é liberado e o job conclui", async () => {
    await sync.requestManualSync(adAccountId, ctx);
    await sync.startSync(adAccountId, ctx); // RUNNING que nunca termina
    await expect(sync.runIncrementalSync(adAccountId, ctx)).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    expect((await account()).sync_requested_at).not.toBeNull();
    await db.from("sync_log").update({ started_at: new Date(NOW.getTime() - 45 * 60_000).toISOString() }).eq("ad_account_id", adAccountId).eq("status", "RUNNING");
    const done = await sync.runIncrementalSync(adAccountId, ctx);
    expect(done.status).toBe("SUCCESS");
    expect((await account()).sync_requested_at).toBeNull();
    expect((await logs()).map((x) => x.status).sort()).toEqual(["FAILED", "SUCCESS"]); // o interrompido fica FAILED (auditável)
  });

  it("pedido feito DURANTE a execução não é perdido", async () => {
    const meta = fakeMeta();
    const original = meta.getInsights;
    meta.getInsights = async (q) => { await sync.requestManualSync(adAccountId, ctx); return original(q); };
    h.metaFactory.mockResolvedValue(meta);
    await sync.runIncrementalSync(adAccountId, ctx);
    expect((await account()).sync_requested_at).not.toBeNull();
  });

  it("falha parcial: níveis com sucesso ficam gravados, a execução fica FAILED com explicação e o último dado válido/last_synced_at é preservado", async () => {
    await sync.runIncrementalSync(adAccountId, ctx);
    const before = await metricRows(); const lastOk = (await account()).last_synced_at;
    h.metaFactory.mockResolvedValue(fakeMeta({ failLevels: ["campaign", "ad"] }));
    const failed = await sync.runIncrementalSync(adAccountId, ctx);
    expect(failed.status).toBe("FAILED");
    expect(failed.error).toMatch(/parcial|níveis/i);
    expect((await metricRows()).length).toBeGreaterThanOrEqual(before.length); // nada apagado
    expect((await account()).last_synced_at).toBe(lastOk); // não avançou: o próximo ciclo refaz a janela
  });

  it("falha total da Meta: FAILED, dados anteriores intactos", async () => {
    await sync.runIncrementalSync(adAccountId, ctx);
    const before = await metricRows();
    h.metaFactory.mockResolvedValue(fakeMeta({ failLevels: ["account", "campaign", "adset", "ad"] }));
    const failed = await sync.runIncrementalSync(adAccountId, ctx);
    expect(failed.status).toBe("FAILED");
    expect(await metricRows()).toEqual(before);
  });

  it("recuperação histórica em lotes: conta parada há ~200 dias fecha em execuções de ≤90 dias, sem lacuna", async () => {
    const stale = new Date(NOW.getTime() - 200 * 86_400_000).toISOString();
    await db.from("ad_accounts").update({ last_synced_at: stale }).eq("id", adAccountId);
    const calls: Insight[] = [];
    h.metaFactory.mockResolvedValue(fakeMeta({ calls }));
    let runs = 0;
    for (; runs < 6; runs++) {
      const r = await sync.runIncrementalSync(adAccountId, ctx);
      expect(r.status).toBe("SUCCESS");
      const last = (await account()).last_synced_at!;
      if (new Date(last).getTime() >= NOW.getTime() - 60_000) { runs++; break; }
    }
    expect(runs).toBeGreaterThan(1);
    expect(runs).toBeLessThanOrEqual(5);
    for (const c of calls) expect(daysBetween(c.since, c.until).length).toBeLessThanOrEqual(92);
    const dates = (await metricRows()).map((r) => r.date);
    const expected = daysBetween(dates[0], dates.at(-1)!);
    expect(dates).toEqual(expected); // contíguo: nenhum dia faltando
    expect(dates.at(-1)).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(NOW));
    expect(new Set(dates).size).toBe(dates.length); // sem duplicidade
  });
});
