import { beforeEach, describe, expect, it, vi } from "vitest";
import { routeForHost } from "@/lib/public-forms/host-routing";
import { computeScenarios } from "@/lib/growth/engine";
import { buildPublicScenarios, pickBenchmarks, publicInputSchema, usedBenchmarks, type PublicInput } from "@/lib/growth/public/scenarios";
import type { Benchmark } from "@/lib/growth/benchmarks";

const FORMS = "form.qarvon.com", CALC = "calculadora.qarvon.com", ADMIN = "os.qarvon.com";
const route = (host: string, path: string) => routeForHost(host, path, FORMS, () => false, CALC).action;
const TOKEN = "A".repeat(43);

describe("isolamento entre as três superfícies", () => {
  it("host da calculadora serve só a lista explícita", () => {
    expect(routeForHost(CALC, "/", FORMS, () => false, CALC)).toEqual({ action: "rewrite", to: "/c" });
    expect(route(CALC, "/c")).toBe("public");
    for (const p of ["/api/calc/session", "/api/calc/simulate", "/api/calc/event", "/api/calc/contact", "/api/calc/schedule", `/api/calc/report/${TOKEN}`]) expect(route(CALC, p)).toBe("public");
  });
  it.each(["/crm", "/financeiro", "/configuracoes", "/growth", "/growth/publica", "/login", "/dashboard", "/forms", "/f/sofa", "/api/forms/progress", "/api/jobs/x", "/api/integrations/x", "/agendar/abc", "/api/calc/report/curto", "/api/calc/outra", "/c/x"])("calculadora não expõe %s", (p) => expect(route(CALC, p)).toBe("notfound"));
  it("host administrativo e de formulários não expõem a calculadora", () => {
    for (const p of ["/c", "/api/calc/session", `/api/calc/report/${TOKEN}`]) { expect(route(ADMIN, p)).toBe("notfound"); expect(route(FORMS, p)).toBe("notfound"); }
  });
  it("comportamentos anteriores permanecem", () => {
    expect(route(ADMIN, "/crm")).toBe("pass");
    expect(route(ADMIN, "/agendar/abc")).toBe("public");
    expect(route(FORMS, "/f/sofa")).toBe("public");
    expect(route(FORMS, "/crm")).toBe("notfound");
  });
});

const input: PublicInput = { mode: "INVESTMENT", niche: "saude", company: "X", mediaInvestment: 10000, targetRevenue: null, targetKind: "INCREMENTAL", currentRevenue: 70000, avgTicket: 3000,
  capacitySales: 10, contributionMargin: 0.5, cpl: 20, qualificationRate: 0.4, schedulingRate: 0.5, showRate: 0.7, closeRate: 0.2, conversionDays: null };

describe("entrada pública e cenários", () => {
  it("valida estritamente (organização, resultados e campos extras são rejeitados)", () => {
    expect(publicInputSchema.safeParse(input).success).toBe(true);
    for (const bad of [{ ...input, organization_id: "x" }, { ...input, results: {} }, { ...input, closeRate: 1.2 }, { ...input, cpl: 0 }, { ...input, avgTicket: -1 }, { ...input, niche: "../x" }])
      expect(publicInputSchema.safeParse(bad).success).toBe(false);
  });
  it("cenários = Base ± variação explícita; base idêntica à informada (conta manual)", () => {
    const s = buildPublicScenarios(input, "Saúde", 0.2);
    expect(s.BASE.closeRate).toBe(0.2);
    expect(s.CONSERVATIVE.closeRate).toBeCloseTo(0.16); expect(s.OPTIMISTIC.closeRate).toBeCloseTo(0.24);
    expect(s.CONSERVATIVE.cpl).toBeCloseTo(24); expect(s.OPTIMISTIC.cpl).toBeCloseTo(16);
    expect(s.CONSERVATIVE.avgTicket).toBeCloseTo(2400); expect(s.OPTIMISTIC.avgTicket).toBeCloseTo(3600);
    expect(computeScenarios(s).BASE.sales).toBe(14);
    expect(s.BASE.agencyFee).toBeNull();
  });
  it("taxas limitadas a 100% e premissas ausentes permanecem ausentes", () => {
    const s = buildPublicScenarios({ ...input, showRate: 0.95, cpl: null }, "Saúde", 0.2);
    expect(s.OPTIMISTIC.showRate).toBe(1);
    expect(s.OPTIMISTIC.cpl).toBeNull();
    expect(computeScenarios(s).BASE.sales).toBeNull();
  });
  it("modo meta usa o mesmo motor", () => {
    const s = buildPublicScenarios({ ...input, mode: "TARGET", mediaInvestment: null, targetRevenue: 60000 }, "Saúde", 0.2);
    expect(computeScenarios(s).BASE.salesWholeNeeded).toBe(20);
  });
});

const bm = (o: Partial<Benchmark>): Benchmark => ({ id: "b", niche: "Saúde", sub_niche: null, platform: null, region: null, objective: null, period_start: null, period_end: null, metric: "CPL", value: "20",
  metric_definition: "d", source_kind: "MARKET_RESEARCH", source: "s", reference_date: "2026-11-01", sample_size: 100, confidence: "MEDIUM", is_demo: false, archived_at: null, origin_class: "EXTERNAL_MARKET",
  currency: "BRL", lead_definition: null, import_ref: null, public_approved: true, ...o });
describe("referências públicas no cálculo", () => {
  it("escolhe maior confiança, depois amostra; ignora outros nichos", () => {
    const p = pickBenchmarks([bm({ id: "1", value: "30", confidence: "LOW" }), bm({ id: "2", value: "20" }), bm({ id: "3", value: "99", niche: "Outro" })], "saude", "Saúde");
    expect(p.CPL?.id).toBe("2");
  });
  it("só atribui a referência se o visitante manteve o valor; alterado vira premissa manual", () => {
    const p = pickBenchmarks([bm({})], "saude", "Saúde");
    expect(usedBenchmarks(p, input)).toHaveLength(1);
    expect(usedBenchmarks(p, { ...input, cpl: 25 })).toHaveLength(0);
  });
  it("sem referências aprovadas: nenhuma é atribuída", () => expect(usedBenchmarks(pickBenchmarks([], "saude", "Saúde"), input)).toEqual([]));
});

// ---------- rotas (RPC simulado; nenhuma integração real)
const rpc = vi.hoisted(() => vi.fn());
const issue = vi.hoisted(() => vi.fn(async (leadId: string, base: string) => `${base}/agendar/tok-${leadId}`));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/scheduling/public-booking", () => ({ issuePublicBookingLinkSystem: issue }));

import { POST as simulate } from "@/app/api/calc/simulate/route";
import { POST as contact } from "@/app/api/calc/contact/route";
import { POST as schedule } from "@/app/api/calc/schedule/route";
import { POST as session } from "@/app/api/calc/session/route";
import { GET as report } from "@/app/api/calc/report/[token]/route";

const config = { niches: [{ key: "saude", label: "Saúde" }], texts: {}, capture_enabled: true, scheduling_enabled: true, notice_version: "1", notice_text: "aviso", promotional_option: false, variation_pct: 0.2,
  benchmarks: [bm({})] };
let ipN = 0;
const req = (body: unknown, raw?: string) => new Request("http://x/api/calc/x", { method: "POST", headers: { "x-forwarded-for": `10.9.${Math.floor(++ipN / 250)}.${ipN % 250}` }, body: raw ?? JSON.stringify(body) }) as never;

describe("API pública", () => {
  beforeEach(() => { rpc.mockReset(); issue.mockClear(); process.env.APP_BASE_URL = "https://os.example.test"; });
  it("recalcula no servidor e persiste só o que o servidor calculou", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "calc_get_public_config" ? { data: config, error: null } : { data: null, error: null }));
    const res = await simulate(req({ sessionToken: TOKEN, input }));
    const body = await res.json();
    expect(body.results.BASE.sales).toBe(14);
    const save = rpc.mock.calls.find((c) => c[0] === "calc_save_simulation")![1];
    expect(save.p_results.BASE.sales).toBe(14);
    expect(save.p_snapshot).toHaveLength(1);
    expect(save.p_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(save)).not.toContain(TOKEN);
  });
  it("rejeita resultados, organização e campos extras vindos do visitante", async () => {
    rpc.mockResolvedValue({ data: config, error: null });
    for (const extra of [{ results: {} }, { organization_id: "x" }, { input: { ...input, organization_id: "x" } }]) {
      const res = await simulate(req({ sessionToken: TOKEN, input, ...extra }));
      expect(res.status).toBe(400);
    }
    expect(rpc.mock.calls.some((c) => c[0] === "calc_save_simulation")).toBe(false);
  });
  it("calculadora desativada => 404; nicho desconhecido => 400", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "QARVON_NOT_FOUND" } });
    expect((await simulate(req({ sessionToken: TOKEN, input }))).status).toBe(404);
    rpc.mockResolvedValue({ data: config, error: null });
    expect((await simulate(req({ sessionToken: TOKEN, input: { ...input, niche: "outro" } }))).status).toBe(400);
  });
  it("limita o tamanho do corpo", async () => {
    expect((await session(req(null, "x".repeat(30_000)))).status).toBe(413);
    expect((await session(req(null, "{não é json"))).status).toBe(400);
  });
  it("sessão devolve token aleatório e grava apenas o hash; atribuição é repassada ao banco filtrar", async () => {
    rpc.mockResolvedValue({ data: "id", error: null });
    const body = await (await session(req({ attribution: { utm_source: "meta" } }))).json();
    expect(body.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const args = rpc.mock.calls[0][1];
    expect(args.p_hash).not.toBe(body.sessionToken);
  });
  it("contato: gera token de relatório, só o hash vai ao banco, e nunca expõe o status do CRM", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "calc_get_public_config" ? { data: config, error: null } : { data: { crm_status: "LINKED_NEW", lead_linked: true, schedulable: true }, error: null }));
    const res = await contact(req({ sessionToken: TOKEN, name: "Ana", whatsapp: "11912345678", email: null, company: null, consent: { notice_version: "1", promotional: false } }));
    const body = await res.json();
    expect(body.reportUrl).toMatch(/^\/api\/calc\/report\/[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(body)).not.toMatch(/LINKED|lead/);
    const args = rpc.mock.calls.find((c) => c[0] === "calc_capture_contact")![1];
    expect(body.reportUrl).not.toContain(args.p_report_hash);
    expect(new Date(args.p_report_expires).getTime()).toBeGreaterThan(Date.now());
  });
  it("contato exige WhatsApp ou e-mail, aviso e ignora campos extras", async () => {
    rpc.mockResolvedValue({ data: config, error: null });
    expect((await contact(req({ sessionToken: TOKEN, name: "Ana", whatsapp: null, email: null, company: null, consent: { notice_version: "1", promotional: false } }))).status).toBe(400);
    expect((await contact(req({ sessionToken: TOKEN, name: "Ana", whatsapp: "11912345678", email: null, company: null, lead_id: "x", consent: { notice_version: "1", promotional: false } }))).status).toBe(400);
  });
  it("agendamento: só com lead da sessão e habilitado; registra o clique; usa a agenda nativa", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "calc_get_booking_target" ? { data: { lead_id: "L1", enabled: true }, error: null } : { data: null, error: null }));
    expect((await (await schedule(req({ sessionToken: TOKEN }))).json()).url).toBe("https://os.example.test/agendar/tok-L1");
    expect(rpc.mock.calls.some((c) => c[0] === "calc_record_event" && c[1].p_type === "SCHEDULE_CLICKED")).toBe(true);
    rpc.mockImplementation(async () => ({ data: { lead_id: null, enabled: true }, error: null }));
    expect((await schedule(req({ sessionToken: TOKEN }))).status).toBe(404);
    expect(issue).toHaveBeenCalledTimes(1);
  });
  it("relatório: token inválido, expirado ou inexistente => 404 idêntico; válido => PDF sem dados internos", async () => {
    const get = (t: string) => report(new Request("http://x/", { headers: { "x-forwarded-for": `10.8.0.${++ipN % 250}` } }), { params: Promise.resolve({ token: t }) });
    expect((await get("curto")).status).toBe(404);
    rpc.mockResolvedValue({ data: null, error: null });
    const miss = await get(TOKEN);
    expect(miss.status).toBe(404);
    expect(await miss.text()).toBe("Not found");
    const sc = buildPublicScenarios(input, "Saúde", 0.2);
    rpc.mockResolvedValue({ data: { company: "Empresa", created_at: "2026-12-10T10:00:00Z", engine_version: "growth-1.1.0", scenarios: sc, results: computeScenarios(sc), benchmark_snapshot: [bm({})], next_steps: "Falar com a Qarvon" }, error: null });
    const ok = await get(TOKEN);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await ok.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
  });
});
