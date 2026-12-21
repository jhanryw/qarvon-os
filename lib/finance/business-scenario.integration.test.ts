// @vitest-environment node
//
// Cenário de negócio REPRESENTATIVO contra Postgres/PostgREST descartáveis (todas as migrations, RLS real, sessão de ADMIN):
// clientes ativos/encerrado, serviços recorrente e pontual, contratos, recebimento parcial, estorno, inadimplência, despesas,
// saldo inicial → MRR, receita recebida × competência, vencidos, caixa, fluxo, LTV da carteira e Dashboard gerencial.
// Reaproveita o código real das telas; só valida o que os testes unitários/pgTAP isolados não cruzam.
// Pula sem E2E_PROXY_URL (use `bash supabase/tests/e2e/run.sh`).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env.E2E_PROXY_URL, SK = process.env.E2E_SERVICE_KEY, AK = process.env.E2E_ANON_KEY, UK = process.env.E2E_USER_KEY;
const live = Boolean(URL_ && SK && AK && UK);
const h = vi.hoisted(() => ({ user: null as unknown, admin: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.user }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
const ORG = "00000000-0000-0000-0000-000000000001";
vi.mock("@/lib/auth/tenant-context", () => ({
  getTenantContext: async () => ({ organizationId: ORG, organization: { timezone: "America/Sao_Paulo" }, profile: { id: "00000000-0000-4000-8000-0000000000a1", role: "ADMIN" } }),
}));

describe.skipIf(!live)("cenário financeiro/comercial representativo (banco real descartável)", () => {
  let user: SupabaseClient;
  let admin: SupabaseClient;
  const ids: Record<string, string> = {};
  const ok = <T,>(r: { data: T; error: unknown }, what: string): T => { if (r.error) throw new Error(`${what}: ${JSON.stringify(r.error)}`); return r.data; };

  beforeAll(async () => {
    admin = createClient(URL_!, SK!, { auth: { persistSession: false } });
    user = createClient(URL_!, AK!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${UK}` } } });
    h.user = user; h.admin = admin;
    const a = admin as unknown as { from: (t: string) => { insert: (v: unknown) => { select: (c: string) => { single: () => Promise<{ data: { id: string }; error: unknown }> } } } };
    const ins = async (key: string, table: string, row: Record<string, unknown>) => { ids[key] = ok(await a.from(table).insert({ organization_id: ORG, ...row }).select("id").single(), table).id; };

    await ins("cat_rev", "financial_categories", { name: "Serviços", kind: "REVENUE", dre_group: "GROSS_REVENUE" });
    await ins("cat_exp", "financial_categories", { name: "Operação", kind: "EXPENSE", dre_group: "OPERATING_EXPENSE" });
    await ins("caixa", "financial_accounts", { name: "Caixa", type: "BANK", initial_balance: 1000 });
    await ins("svc", "service_types", { name: "Gestão de tráfego" });

    // A ativo (recorrente), B ativo (pontual), C encerrado (churn)
    await ins("A", "clients", { trade_name: "Cliente A", status: "ACTIVE", relationship_started_at: "2026-06-01" });
    await ins("B", "clients", { trade_name: "Cliente B", status: "ACTIVE", relationship_started_at: "2026-11-01" });
    await ins("C", "clients", { trade_name: "Cliente C", status: "CHURNED", relationship_started_at: "2026-01-10", relationship_ended_at: "2026-10-31" });
    await ins("csA", "client_services", { client_id: ids.A, service_type_id: ids.svc, billing_type: "RECURRING", amount: 3000 });
    await ins("csB", "client_services", { client_id: ids.B, service_type_id: ids.svc, billing_type: "ONE_TIME", amount: 5000 });
    await ins("kA", "contracts", { client_id: ids.A, title: "Contrato A", billing_type: "RECURRING", status: "ACTIVE", monthly_value: 3000, starts_at: "2026-06-01" });
    await ins("kB", "contracts", { client_id: ids.B, title: "Contrato B", billing_type: "ONE_TIME", status: "ACTIVE", total_value: 5000, starts_at: "2027-02-01" });
    await ins("kC", "contracts", { client_id: ids.C, title: "Contrato C", billing_type: "RECURRING", status: "TERMINATED", monthly_value: 2000, starts_at: "2026-01-10", ends_at: "2026-10-31" });

    const title = (d: string, amount: number, due: string, client: string) => ({ description: d, amount, due_date: due, competence_date: due, client_id: ids[client], category_id: ids.cat_rev });
    await ins("R1", "receivables", title("Mensalidade A dez", 3000, "2026-12-01", "A"));
    await ins("R2", "receivables", title("Mensalidade A jan", 3000, "2027-01-05", "A"));
    await ins("R3", "receivables", title("Mensalidade C nov (inadimplente)", 1000, "2026-11-30", "C"));
    await ins("R4", "receivables", title("Setup B", 500, "2026-12-10", "B"));
    await ins("P1", "payables", { description: "Ferramentas", amount: 800, due_date: "2026-12-05", competence_date: "2026-12-05", category_id: ids.cat_exp });
    await ins("P2", "payables", { description: "Contador", amount: 300, due_date: "2026-12-30", competence_date: "2026-12-30", category_id: ids.cat_exp });

    // pagamentos pelas RPCs reais (atômicas, auditáveis), na sessão do ADMIN
    const pay = async (rpc: "register_receivable_payment" | "register_payable_payment", idKey: string, amount: number, paidAt: string) =>
      ok(await user.rpc(rpc, rpc === "register_receivable_payment"
        ? { p_receivable_id: ids[idKey], p_financial_account_id: ids.caixa, p_amount: amount, p_paid_at: paidAt, p_note: "cenário" }
        : { p_payable_id: ids[idKey], p_financial_account_id: ids.caixa, p_amount: amount, p_paid_at: paidAt, p_note: "cenário" }), rpc);
    await pay("register_receivable_payment", "R1", 3000, "2026-12-02");
    await pay("register_receivable_payment", "R3", 400, "2026-12-05");   // parcial
    await pay("register_receivable_payment", "R4", 500, "2026-12-11");   // depois estornado
    await pay("register_payable_payment", "P1", 800, "2026-12-05");
    const { data: p4 } = await admin.from("receivable_payments").select("id").eq("receivable_id", ids.R4).single();
    ok(await user.rpc("reverse_receivable_payment", { p_payment_id: p4!.id }), "reverse");
  });

  const dec = { from: "2026-12-01", to: "2026-12-31" };

  it("regime de caixa × competência: recebido não inclui estorno; competência inclui o título", async () => {
    const m = await import("@/lib/finance/metrics");
    expect(await m.getReceivedRevenue(dec)).toBe(3400);        // 3000 + 400 parcial; 500 estornado fora
    expect(await m.getPaidExpenses(dec)).toBe(800);
    expect(await m.getCompetenceRevenue(dec)).toBe(3500);      // R1 3000 + R4 500 (competência de dezembro)
    expect(await m.getCompetenceExpenses(dec)).toBe(1100);     // 800 + 300
  });

  it("saldo inicial + recebimentos − pagamentos (sem estorno) = caixa; vencidos e em aberto corretos", async () => {
    const m = await import("@/lib/finance/metrics");
    expect(await m.getCashBalance("2026-12-20")).toBe(3600);   // 1000 + 3400 − 800
    expect(await m.getOverdueReceivables("2026-12-20")).toBe(1100); // R3 saldo 600 + R4 500 (estornado volta a aberto)
    expect(await m.getOpenReceivables()).toBe(4100);           // + R2 3000 ainda a vencer
    expect(await m.getOpenPayables()).toBe(300);
    expect(await m.getOverduePayables("2026-12-20")).toBe(0);
  });

  it("MRR só de contrato recorrente ATIVO (pontual e encerrado ficam fora); ARR = 12× MRR; receita contratada futura", async () => {
    const m = await import("@/lib/finance/metrics");
    expect(await m.getMrr("2026-12-20")).toBe(3000);
    expect(await m.getArr()).toBe((await m.getMrr()) * 12);
    expect(await m.getContractedFutureRevenue({ from: "2027-01-01", to: "2027-03-31" })).toBe(3000 * 3 + 5000);
  });

  it("LTV da carteira: cliente encerrado e ativos entram sem contar como zero quando sem histórico completo", async () => {
    const { getPortfolio } = await import("@/lib/finance/portfolio-queries");
    const p = await getPortfolio();
    // o banco descartável é compartilhado com os outros cenários: compara com a contagem real de clientes comerciais
    const count = async (status: string) => (await admin.from("clients").select("id", { count: "exact", head: true }).eq("organization_id", ORG).eq("status", status).eq("is_internal", false)).count;
    expect(p.averageActive.population).toBe(await count("ACTIVE"));
    expect(p.averageChurned.population).toBe(await count("CHURNED"));
    expect(p.averageChurned.population).toBe(1);
    expect(JSON.stringify(p)).not.toMatch(/NaN/);
  });

  it("fluxo de caixa: saldo de hoje + eventos previstos (a receber R2, a pagar P2) sem erro", async () => {
    const { getCashFlow } = await import("@/lib/finance/projection-queries");
    const f = await getCashFlow();
    expect(f.balance).toBe(3600);
    expect(f.events.some((e) => e.direction === "IN" && Number(e.amount) === 3000)).toBe(true);
    expect(f.events.some((e) => e.direction === "OUT" && Number(e.amount) === 300)).toBe(true);
  });

  it("Dashboard gerencial: seções financeira/comercial/operacional carregam e batem com as métricas", async () => {
    const { getManagerialDashboard } = await import("@/lib/dashboard-gerencial/queries");
    const d = await getManagerialDashboard(dec);
    expect(d.sectionErrors).toEqual({});
    expect(d.financial).not.toBeNull();
    expect(d.financial!.mrr).toBe(3000);
    expect(d.financial!.receivedRevenue).toBe(3400);
    expect(d.financial!.competenceRevenue).toBe(3500);
    expect(d.financial!.overdueReceivables).toBe(1100);
    const { count } = await admin.from("clients").select("id", { count: "exact", head: true }).eq("organization_id", ORG).eq("status", "ACTIVE").eq("is_internal", false);
    expect(d.operational!.activeClientsCount).toBe(count);
  });

  it("Cockpit: indicadores consistentes com o financeiro; indisponível nunca vira zero", async () => {
    const { getCockpitSnapshot } = await import("@/lib/cockpit/queries");
    // sem concessão (executive_access) o Cockpit é negado — a regra vale também para ADMIN
    await expect(getCockpitSnapshot(undefined, new Date("2026-12-20T15:00:00Z"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await admin.from("executive_access").upsert({ profile_id: "00000000-0000-4000-8000-0000000000a1", organization_id: ORG });
    const snap = await getCockpitSnapshot(undefined, new Date("2026-12-20T15:00:00Z"));
    const all = snap.sections.flatMap((x) => x.indicators);
    expect(all.length).toBeGreaterThan(5);
    for (const i of all) {
      if (i.value === null) expect(["UNAVAILABLE", "STALE", "PARTIAL"]).toContain(i.status);
      else expect(Number.isFinite(i.value)).toBe(true);
    }
    const mrr = all.find((i) => /mrr/i.test(i.key));
    if (mrr) expect(mrr.value).toBe(3000);
    expect(JSON.stringify(snap)).not.toMatch(/NaN/);
  });
});
