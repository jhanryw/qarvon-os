// @vitest-environment node
//
// Verba de anúncios + Inteligência de performance contra Postgres/PostgREST REAIS e DESCARTÁVEIS (todas as migrations):
// consultas, RPCs, colunas, policies e grants — com a sessão de um ADMIN (RLS) e com o service role (job).
// Cliente SEM o generic <Database> de propósito: types/database.ts ainda não cobre todas as tabelas de verba/performance.
// Pula sem E2E_PROXY_URL (use `bash supabase/tests/e2e/run.sh`).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env.E2E_PROXY_URL, SK = process.env.E2E_SERVICE_KEY, AK = process.env.E2E_ANON_KEY, UK = process.env.E2E_USER_KEY;
const live = Boolean(URL_ && SK && AK && UK);
const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.client }));

const ORG = "00000000-0000-0000-0000-000000000001";
const TZ = "America/Sao_Paulo";
const dayOffset = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + n * 86_400_000));

describe.skipIf(!live)("verba e performance (banco real descartável)", () => {
  let admin: SupabaseClient;
  let user: SupabaseClient;
  let accountId = ""; let clientId = ""; let adSetId = "";

  beforeAll(async () => {
    admin = createClient(URL_!, SK!, { auth: { persistSession: false } });
    user = createClient(URL_!, AK!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${UK}` } } });
    h.client = admin;
    const ok = <T,>(r: { data: T; error: unknown }): T => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
    clientId = ok(await admin.from("clients").insert({ organization_id: ORG, trade_name: "Cliente Verba" }).select("id").single())!.id;
    accountId = ok(await admin.from("ad_accounts").insert({ organization_id: ORG, client_id: clientId, meta_account_id: "act_200", name: "Conta Verba", currency: "BRL", timezone: TZ, status: "ACTIVE", last_synced_at: new Date().toISOString() }).select("id").single())!.id;
    ok(await admin.from("sync_log").insert({ organization_id: ORG, ad_account_id: accountId, status: "SUCCESS", started_at: new Date(Date.now() - 60_000).toISOString(), finished_at: new Date().toISOString() }));
    const camp = ok(await admin.from("campaigns").insert({ organization_id: ORG, ad_account_id: accountId, meta_id: "c1", name: "Campanha 1", status: "ACTIVE", objective: "OUTCOME_LEADS" }).select("id").single())!.id;
    adSetId = ok(await admin.from("ad_sets").insert({ organization_id: ORG, ad_account_id: accountId, campaign_id: camp, meta_id: "s1", name: "Conjunto 1", status: "ACTIVE", optimization_goal: "LEAD_GENERATION" }).select("id").single())!.id;
    const days = Array.from({ length: 14 }, (_, i) => dayOffset(-(i + 1)));
    ok(await admin.from("ad_metrics_daily").insert(days.flatMap((date) => [
      { organization_id: ORG, ad_account_id: accountId, entity_type: "AD_ACCOUNT", entity_id: accountId, date, currency: "BRL", spend: 100, leads: 5 },
      { organization_id: ORG, ad_account_id: accountId, entity_type: "AD_SET", entity_id: adSetId, date, currency: "BRL", spend: 100, leads: 5 },
    ])));
    ok(await admin.from("ad_budget_settings").insert({ organization_id: ORG, ad_account_id: accountId, payment_mode: "PREPAID" }));
    ok(await admin.from("ad_budget_entries").insert({ organization_id: ORG, ad_account_id: accountId, kind: "BALANCE", amount: 250, occurred_at: new Date(Date.now() - 3_600_000).toISOString() }));
    ok(await admin.from("ad_budget_api_snapshots").insert({ organization_id: ORG, ad_account_id: accountId, synced_at: new Date().toISOString(), is_prepay: true }));
    ok(await admin.from("performance_profiles").insert({ organization_id: ORG, client_id: clientId, ad_account_id: accountId, label: "Leads", result_kind: "LEADS", goal_cost: 30 }));
  });

  it("verba: posição calculada com saldo informado, consumo e autonomia (sessão do usuário, sob RLS)", async () => {
    const { loadPositions } = await import("@/lib/ad-budget/load");
    const positions = await loadPositions(user, ORG, new Date());
    const p = positions.find((x) => x.accountId === accountId)!;
    expect(p).toBeTruthy();
    expect(p.stale).toBe(false);
    expect(p.available).not.toBeNull();
    expect(p.autonomyDays).not.toBeNull();
  });

  it("verba: job grava eventos/alertas sem erro (service role, RPC record_meta_marketing_alerts_system)", async () => {
    const { runBudgetForAllOrganizations } = await import("@/lib/ad-budget/job");
    const res = await runBudgetForAllOrganizations();
    expect(res.find((r) => r.organizationId === ORG)).toMatchObject({ errorCode: null });
  });

  it("verba: lançamento manual de saldo (tabela, constraint e RLS para ADMIN) e leitura por RLS", async () => {
    const ins = await user.from("ad_budget_entries").insert({ organization_id: ORG, ad_account_id: accountId, kind: "RECHARGE", amount: 100 });
    expect(ins.error, JSON.stringify(ins.error)).toBeNull();
    const rd = await user.from("ad_budget_entries").select("id").eq("ad_account_id", accountId);
    expect(rd.error).toBeNull();
    expect(rd.data!.length).toBeGreaterThanOrEqual(2);
  });

  it("performance: carregamento (RLS) → avaliação com dados suficientes e sem classificar por tendência indevida", async () => {
    const { loadInput, loadSettings } = await import("@/lib/performance/load");
    const { evaluate } = await import("@/lib/performance/engine");
    const settings = await loadSettings(user, ORG);
    const input = await loadInput(user, ORG, new Date());
    expect(input.accounts.map((a) => a.id)).toContain(accountId);
    expect(input.profiles.length).toBeGreaterThan(0);
    const ev = evaluate(input, settings, new Date());
    expect(ev.groups.length).toBeGreaterThan(0);
    expect(JSON.stringify(ev)).not.toMatch(/NaN|undefined/);
  });

  it("performance: job completo grava alertas e relatório diário sem erro", async () => {
    const { runPerformanceForAllOrganizations } = await import("@/lib/performance/job");
    const res = await runPerformanceForAllOrganizations(new Date(Date.now() + 23 * 3_600_000)); // após o horário do relatório
    expect(res.find((r) => r.organizationId === ORG)).toMatchObject({ errorCode: null });
    const rep = await user.from("performance_reports").select("revision, status").eq("organization_id", ORG);
    expect(rep.error).toBeNull();
  });

  it("performance: meta de custo atingida classifica corretamente; conta sem campanhas não recebe recomendação inventada", async () => {
    const { evaluate } = await import("@/lib/performance/engine");
    const { loadInput, loadSettings } = await import("@/lib/performance/load");
    const { data: empty } = await admin.from("ad_accounts").insert({ organization_id: ORG, client_id: clientId, meta_account_id: "act_201", name: "Conta Vazia", currency: "BRL", timezone: TZ, status: "ACTIVE" }).select("id").single();
    const ev = evaluate(await loadInput(admin, ORG, new Date()), await loadSettings(admin, ORG), new Date());
    // custo por lead = 100/5 = 20 contra meta 30 → melhor que a meta, com resultados suficientes
    const main = ev.groups.find((g) => g.accountIds.includes(accountId) && g.kind === "LEADS");
    expect(main).toBeTruthy();
    expect(main!.windows.d7.current.cost).toBe(20);
    expect(main!.vsGoal?.classification).toBe("ABOVE");
    // conta sem campanha/modelo: aparece como conta (para frescor), mas em nenhum grupo — nada é recomendado sobre ela
    expect(ev.accounts.some((a) => a.id === empty!.id)).toBe(true);
    expect(ev.groups.some((g) => g.accountIds.includes(empty!.id))).toBe(false);
  });
});
