// @vitest-environment node
//
// Push comercial de ponta a ponta contra Postgres + PostgREST REAIS e DESCARTÁVEIS: rotas públicas reais
// (formulário e agendamento), gatilhos, outbox, fila e conteúdo. Só o transporte Web Push é simulado.
// Pula sem E2E_PROXY_URL (use `bash supabase/tests/e2e/run.sh`, com o seed de lá).
import { appendFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env.E2E_PROXY_URL, SK = process.env.E2E_SERVICE_KEY;
const live = Boolean(URL_ && SK);
const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.client }));

const ORG = "00000000-0000-0000-0000-000000000001";
const USER = "00000000-0000-4000-8000-0000000000a1";
const OTHER_ORG = "00000000-0000-4000-8000-0000000000f0";
const OTHER_USER = "00000000-0000-4000-8000-0000000000f1";

// exemplos de payload para revisão (só quando E2E_EVIDENCE aponta um arquivo)
const evidence = (label: string, data: object) => { if (process.env.E2E_EVIDENCE) appendFileSync(process.env.E2E_EVIDENCE, `${label}: ${JSON.stringify(data)}\n`); };

type Sent = { endpoint: string; data: { title: string; body: string; url: string }; urgent: boolean };

describe.skipIf(!live)("push de lead e reunião (banco real descartável)", () => {
  let db: SupabaseClient;
  let version = "";
  const sent: Sent[] = [];
  let status = 201;
  let clock = Date.now();
  const send = vi.fn(async (_c: unknown, sub: { endpoint: string }, data: object, urgent: boolean) => { sent.push({ endpoint: sub.endpoint, data: data as Sent["data"], urgent }); return status; });
  const run = async (advanceMinutes = 0) => {
    clock += advanceMinutes * 60_000;
    const { runPushQueue } = await import("@/lib/notifications/outbox");
    sent.length = 0;
    await runPushQueue(new Date(clock), send);
    // outros testes em paralelo geram avisos de verba/performance na mesma organização: aqui só os comerciais
    return sent.filter((s) => s.endpoint.endsWith("/own") && /^\/(crm|agenda)/.test(s.data.url));
  };

  function payload(session: string, name: string, phone: string, budget: "alta" | "baixa" | null, event = "e1") {
    const status_ = budget === "alta" ? "qualified" : budget === "baixa" ? "disqualified" : "pending";
    const now = new Date().toISOString();
    return {
      event_id: `${session}-${event}`, event_type: budget === "alta" ? "form_qualified" : budget === "baixa" ? "form_disqualified" : "form_progress",
      session_id: session, form: { id: "e2e-form", slug: "e2e-form", niche: "E2E", version, page_url: "http://localhost/f/e2e-form" },
      status: budget ? status_ : "in_progress", contactable: true, qualification: { status: status_, disqualification_reason: null },
      progress: { current_step_id: "verba", current_step_index: 2, last_completed_step_id: "whatsapp" },
      answers: { name, instagram: null, whatsapp: { country: "BR", country_code: "55", national_number: phone, e164: `+55${phone}`, display: phone }, monthly_revenue: null, accepted_media_investment: null, meeting_availability: null, custom: budget ? { verba: budget } : {} },
      attribution: { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, fbclid: null, gclid: null, ttclid: null, fbp: null, fbc: null, referrer: null, landing_page: null },
      metadata: { started_at: now, updated_at: now, completed_at: budget ? now : null, duration_seconds: 10, timezone: "America/Fortaleza", language: "pt-BR", user_agent: "vitest" },
    };
  }
  async function submit(p: ReturnType<typeof payload>): Promise<string | null> {
    const { POST } = await import("@/app/api/forms/progress/route");
    const { NextRequest } = await import("next/server");
    const res = await POST(new NextRequest("http://localhost/api/forms/progress", { method: "POST", body: JSON.stringify(p), headers: { "x-forwarded-for": "10.0.0.1" } }));
    expect(res.status).toBe(200);
    return (await res.json()).lead_id;
  }

  beforeAll(async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "p"); vi.stubEnv("VAPID_PRIVATE_KEY", "s"); vi.stubEnv("VAPID_SUBJECT", "mailto:e2e@e2e.test"); vi.stubEnv("INTEGRATION_TOKEN_PEPPER", "e2e");
    db = createClient(URL_!, SK!, { auth: { persistSession: false } });
    h.client = db;
    const { data: form } = await db.from("public_forms").select("id").eq("slug", "e2e-form").single();
    const { data: v } = await db.from("public_form_versions").select("config").eq("form_id", form!.id).eq("status", "PUBLISHED").single();
    version = v!.config.version;
    await db.from("push_subscriptions").insert({ organization_id: ORG, profile_id: USER, endpoint: "https://fcm.googleapis.com/fcm/send/own", p256dh: "k", auth: "a" });
    await db.from("organizations").insert({ id: OTHER_ORG, name: "Outra" });
    // perfil de outra organização com aparelho (criado pelo run.sh em auth.users): nunca pode receber
    await db.from("profiles").insert({ id: OTHER_USER, organization_id: OTHER_ORG, name: "Outro", email: "x@e2e.test", role: "ADMIN" });
    await db.from("push_subscriptions").insert({ organization_id: OTHER_ORG, profile_id: OTHER_USER, endpoint: "https://fcm.googleapis.com/fcm/send/other", p256dh: "k", auth: "a" });
    await db.from("notification_outbox").delete().eq("organization_id", ORG);
  });

  it("lead qualificado: um push específico, sem telefone, com destino no lead", async () => {
    const lead = await submit(payload("s-q", "Maria Qualificada", "85988880001", "alta"));
    const got = await run();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ urgent: true, data: { title: "Novo lead qualificado", body: "Maria Qualificada — E2E.", url: `/crm?lead=${lead}` } });
    expect(JSON.stringify(got[0].data)).not.toMatch(/988880001|alta/);
    evidence("qualificado", got[0].data);
  });

  it("reenvio do mesmo evento, evento novo da mesma sessão e nova execução não repetem", async () => {
    await submit(payload("s-q", "Maria Qualificada", "85988880001", "alta"));
    await submit(payload("s-q", "Maria Qualificada", "85988880001", "alta", "e2"));
    expect(await run()).toHaveLength(0);
    expect(await run(10)).toHaveLength(0);
  });

  it("recontato legítimo: um aviso próprio por submissão, no lead existente e sem duplicar o lead", async () => {
    const leads = async () => (await db.from("leads").select("id").eq("organization_id", ORG).eq("name", "Maria Qualificada")).data!;
    const [{ id }] = await leads();
    await db.from("form_sessions").update({ completed_at: new Date(Date.now() - 600_000).toISOString() }).eq("session_key", "s-q");
    expect(await submit(payload("s-q2", "Maria Qualificada", "85988880001", "alta"))).toBe(id);
    const got = await run();
    expect(got.map((g) => g.data)).toEqual([expect.objectContaining({ title: "Lead demonstrou interesse novamente", body: "Maria Qualificada — E2E.", url: `/crm?lead=${id}` })]);
    evidence("recontato", got[0].data);
    // retentativa/recarga da mesma submissão
    await submit(payload("s-q2", "Maria Qualificada", "85988880001", "alta"));
    await submit(payload("s-q2", "Maria Qualificada", "85988880001", "alta", "e2"));
    expect(await run(10)).toHaveLength(0);
    // sessão gêmea (duas abas, mesmas respostas em seguida): duplicidade técnica
    await submit(payload("s-q3", "Maria Qualificada", "85988880001", "alta"));
    expect(await run()).toHaveLength(0);
    // outra submissão legítima (respostas diferentes) avisa de novo
    await submit(payload("s-q4", "Maria Qualificada", "85988880001", "baixa"));
    expect((await run()).map((g) => g.data.title)).toEqual(["Lead demonstrou interesse novamente"]);
    expect(await leads()).toHaveLength(1);
  });

  it("excluir o lead (fluxo controlado) tira o nome dos avisos, cancela o que estava na fila e não deixa renascer", async () => {
    status = 503; // fica pendente na fila
    const lead = await submit(payload("s-x", "Pessoa Excluida", "85988880008", "alta"));
    expect(await run()).toHaveLength(1);
    status = 201;
    const user = createClient(URL_!, process.env.E2E_ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${process.env.E2E_USER_KEY}` } } });
    const preview = await user.rpc("deletion_preview", { p_entity: "lead", p_id: lead });
    expect(preview.error).toBeNull();
    const done = await user.rpc("deletion_execute", { p_entity: "lead", p_id: lead, p_fingerprint: preview.data.fingerprint, p_reason: "teste" });
    expect(done.error).toBeNull();
    expect((await db.from("leads").select("id").eq("id", lead)).data).toEqual([]);
    const rows = async () => (await db.from("notifications").select("title, body, public_body, archived_at").eq("url", `/crm?lead=${lead}`)).data!;
    const kept = await rows();
    expect(kept.length).toBeGreaterThan(0);
    expect(JSON.stringify(kept)).not.toContain("Pessoa");
    expect(kept.every((n) => n.archived_at && n.title === "Novo lead qualificado")).toBe(true);
    expect(await run(5)).toHaveLength(0); // a reentrega pendente é descartada
    // corrida: aviso montado antes da exclusão e gravado depois
    await db.from("notifications").delete().eq("url", `/crm?lead=${lead}`);
    await db.from("notifications").insert({ organization_id: ORG, profile_id: USER, topic: "LEAD", severity: "INFO", title: "Novo lead qualificado", body: "Pessoa Excluida — E2E.", url: `/crm?lead=${lead}`, dedupe_key: `lead:${lead}` });
    expect(JSON.stringify(await rows())).not.toContain("Pessoa");
  });

  it("desqualificado (sem agendar) também avisa; resposta incompleta não", async () => {
    await submit(payload("s-d", "Beto Fora", "85988880002", "baixa"));
    await submit(payload("s-p", "Caio Meio", "85988880003", null));
    const got = await run();
    expect(got.map((g) => g.data.title)).toEqual(["Novo lead desqualificado"]);
    evidence("desqualificado", got[0].data);
  });

  it("preferência de ocultar o nome do lead", async () => {
    await db.from("notification_preferences").upsert({ profile_id: USER, organization_id: ORG, lead_name: false }, { onConflict: "profile_id" });
    await submit(payload("s-h", "Nome Oculto", "85988880004", "alta"));
    const got = await run();
    expect(got[0].data).toMatchObject({ title: "Novo lead qualificado", body: "E2E — novo contato recebido pelo formulário." });
    expect(JSON.stringify(got[0].data)).not.toContain("Oculto");
    evidence("nome oculto", got[0].data);
    await db.from("notification_preferences").delete().eq("profile_id", USER);
  });

  it("falha do serviço de push não afeta o formulário; reenvia depois da espera, uma única vez", async () => {
    status = 503;
    const lead = await submit(payload("s-f", "Fila Falha", "85988880005", "alta"));
    expect(lead).toBeTruthy();
    expect((await run()).map((s) => s.data.title + " / " + s.data.body)).toEqual(["Novo lead qualificado / Fila Falha — E2E."]);
    expect(await run()).toHaveLength(0); // ainda na espera
    status = 201;
    expect(await run(2)).toHaveLength(1);
    expect(await run(70)).toHaveLength(0);
    const { data: n } = await db.from("notifications").select("id, push_deliveries(status, attempts)").eq("url", `/crm?lead=${lead}`).eq("profile_id", USER);
    expect(n).toHaveLength(1);
    expect(n![0].push_deliveries).toEqual([{ status: "SENT", attempts: 2 }]);
  });

  it("agendamento posterior gera o aviso de reunião, separado do aviso do lead; reagendar e cancelar também", async () => {
    const { getBookingTypePublic, listSlots, createBooking, rescheduleBooking, cancelBooking } = await import("@/lib/scheduling/booking-service");
    await submit(payload("s-b", "Ana Agenda", "85988880006", "alta"));
    expect((await run()).map((g) => g.data.title)).toEqual(["Novo lead qualificado"]);
    const type = (await getBookingTypePublic("diagnostico"))!;
    const slots = await listSlots(type);
    const booked = await createBooking({ slug: "diagnostico", startsAt: slots[3].startsAt, name: "Ana Agenda", email: "ana@e2e.test", phone: "+5585988880006", idempotencyKey: crypto.randomUUID() });
    const created = await run();
    expect(created).toHaveLength(1);
    expect(created[0].data.title).toBe("Nova reunião agendada");
    expect(created[0].data.body).toMatch(/^Diagnóstico — reunião confirmada para (hoje|amanhã|\d\d\/\d\d), às \d{1,2}h/);
    expect(created[0].data.url).toBe(`/agenda/agendamentos?id=${booked.bookingId}`);
    evidence("reunião", created[0].data);

    await rescheduleBooking(booked.manageToken, slots[6].startsAt);
    expect((await run()).map((g) => g.data.title)).toEqual(["Reunião reagendada"]);
    await cancelBooking(booked.manageToken);
    const cancelled = await run();
    expect(cancelled.map((g) => g.data.title)).toEqual(["Reunião cancelada"]);
    evidence("cancelamento", cancelled[0].data);
  });

  it("outra organização não recebe nada", async () => {
    await submit(payload("s-o", "Isolado Teste", "85988880007", "alta"));
    await run();
    expect(sent.every((s) => s.endpoint.endsWith("/own"))).toBe(true);
    const { data } = await db.from("notifications").select("organization_id").neq("organization_id", ORG);
    expect(data).toEqual([]);
  });

  it("lead criado fora do formulário (integração ou manual) avisa uma única vez", async () => {
    const { data: stage } = await db.from("pipeline_stages").select("id, pipeline_id").eq("organization_id", ORG).eq("stage_type", "OPEN").limit(1).single();
    const { data: lead, error } = await db.from("leads").insert({ organization_id: ORG, pipeline_id: stage!.pipeline_id, stage_id: stage!.id, name: "Lia Manual" }).select("id").single();
    expect(error).toBeNull();
    const got = await run();
    expect(got.map((g) => g.data)).toEqual([expect.objectContaining({ title: "Novo lead recebido", body: "Lia Manual — sem origem informada.", url: `/crm?lead=${lead!.id}` })]);
    expect(await run(5)).toHaveLength(0);
  });

  it("motor: simulação não envia; ativo envia uma vez com cliente, reavisa no dia seguinte e avisa a recuperação", async () => {
    const client = crypto.randomUUID();
    await db.from("clients").insert({ id: client, organization_id: ORG, trade_name: "Cliente Motor" });
    const { error } = await db.from("meta_marketing_alerts").insert({ organization_id: ORG, client_id: client, type: "SYNC_FAILED", context_key: "SYNC_FAILED", severity: "CRITICAL", message: "Cliente Motor: falha na sincronização." });
    expect(error).toBeNull();
    const mine = async (advance = 0) => { await run(advance); return sent.filter((s) => s.endpoint.endsWith("/own") && s.data.url === `/trafego-pago/${client}`); };
    const config = (mode: string) => db.from("client_notification_settings").upsert({ client_id: client, organization_id: ORG, config: { types: { SYNC_FAILED: mode } } }, { onConflict: "client_id" });

    await config("SIMULATION");
    expect(await mine()).toHaveLength(0);
    const rows = async () => (await db.from("notification_occurrences").select("simulated, resolved_at").eq("client_id", client)).data;
    expect(await rows()).toEqual([{ simulated: true, resolved_at: null }]);

    await config("ON");
    expect((await mine()).map((g) => g.data.title)).toEqual(["Cliente Motor | Falha na sincronização da Meta"]);
    expect(await mine()).toHaveLength(0);
    // reaviso: amanhã ao meio-dia de Fortaleza. Confere o aviso gravado (a entrega usa o horário real do banco,
    // então um relógio adiantado a consideraria vencida).
    const tomorrow = new Date(Date.now() + 24 * 3_600_000).toISOString().slice(0, 10);
    await mine((Date.parse(`${tomorrow}T15:00:00Z`) - clock) / 60_000);
    await run();
    const daily = await db.from("notifications").select("title").eq("profile_id", USER).eq("url", `/trafego-pago/${client}`).like("title", "%(continua)");
    expect(daily.data).toHaveLength(1);
    clock = Date.now();
    await db.from("meta_marketing_alerts").update({ resolved_at: new Date(Date.now() + 60_000).toISOString() }).eq("client_id", client);
    expect((await mine()).map((g) => g.data.title)).toEqual(["Cliente Motor | Resolvido: Falha na sincronização da Meta"]);
    expect(await mine()).toHaveLength(0);
    expect((await rows())![0].resolved_at).not.toBeNull();
    await db.from("client_notification_settings").delete().eq("client_id", client);
  });

  it("etapa 2: às 8h lê as métricas em lote, envia um relatório por cliente e um aviso por variação, sem repetir", async () => {
    const ok = async <T,>(q: PromiseLike<{ data: T; error: { message: string } | null }>) => { const { data, error } = await q; expect(error?.message).toBeUndefined(); return data; };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
    const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) - offset * 86_400_000).toISOString().slice(0, 10);
    const [client, account, campaign, adSet] = [1, 2, 3, 4].map(() => crypto.randomUUID());
    clock = Date.parse(`${today}T15:00:00Z`);
    await ok(db.from("clients").insert({ id: client, organization_id: ORG, trade_name: "Cliente Relatório" }));
    await ok(db.from("ad_accounts").insert({ id: account, organization_id: ORG, client_id: client, meta_account_id: "999000111", name: "Conta R", currency: "BRL", timezone: "America/Fortaleza", status: "ACTIVE", last_synced_at: new Date(clock - 3_600_000).toISOString() }));
    await ok(db.from("campaigns").insert({ id: campaign, organization_id: ORG, ad_account_id: account, meta_id: "c-r", name: "C", status: "ACTIVE", objective: "MESSAGES" }));
    await ok(db.from("ad_sets").insert({ id: adSet, organization_id: ORG, ad_account_id: account, campaign_id: campaign, meta_id: "s-r", name: "S", status: "ACTIVE", optimization_goal: "CONVERSATIONS" }));
    await ok(db.from("sync_log").insert({ organization_id: ORG, ad_account_id: account, status: "SUCCESS", started_at: new Date(Date.now() - 60_000).toISOString(), finished_at: new Date().toISOString() }));
    // ontem: metade das conversas pelo mesmo investimento
    const rows = Array.from({ length: 15 }, (_, i) => i + 1).flatMap((i) => [["AD_SET", adSet], ["AD_ACCOUNT", account]].map(([entity_type, entity_id]) => ({
      organization_id: ORG, ad_account_id: account, entity_type, entity_id, date: day(i), currency: "BRL", spend: 100, impressions: 10000, clicks: 200, link_clicks: 100, conversations_started: i === 1 ? 5 : 10,
    })));
    await ok(db.from("ad_metrics_daily").insert(rows));
    await ok(db.from("client_notification_settings").insert({ client_id: client, organization_id: ORG, config: { types: { DAILY_REPORT: "ON", COST_UP: "ON", VOLUME_DOWN: "ON" } } }));

    let bodies: Record<string, string> = {};
    const mine = async () => {
      await run();
      const got = sent.filter((s) => s.endpoint.endsWith("/own") && s.data.url.startsWith(`/clientes/${client}`));
      bodies = Object.fromEntries(got.map((s) => [s.data.title, s.data.body.replace(/\u00a0/g, " ")]));
      got.forEach((s) => evidence("motor", s.data));
      return Object.keys(bodies).sort();
    };
    // o que chega ao aparelho: cliente e acontecimento no título, números no corpo
    expect(await mine()).toEqual(["Cliente Relatório | Conversas caíram 50%", "Cliente Relatório | Custo por conversa aumentou 100%", "Cliente Relatório | Relatório diário"]);
    expect(bodies["Cliente Relatório | Relatório diário"]).toBe("R$ 100,00 investidos · 5 conversas · R$ 20,00 por conversa (+100% vs. 7 dias).");
    expect(bodies["Cliente Relatório | Custo por conversa aumentou 100%"]).toMatch(/^Custo de R\$ 20,00 por conversa ontem, contra R\$ 10,00 na média dos 7 dias anteriores \(\+100%\)/);
    expect(bodies["Cliente Relatório | Conversas caíram 50%"]).toMatch(/^5 conversas ontem, contra 10 na média dos 7 dias anteriores \(-50%\)/);
    expect(await mine()).toEqual([]);
    const reports = await ok(db.from("client_daily_reports").select("report_date, simulated, complete, notified_at, full_text").eq("client_id", client));
    expect(reports).toHaveLength(1);
    expect(reports![0]).toMatchObject({ report_date: day(1), simulated: false, complete: true });
    expect(reports![0].notified_at).not.toBeNull();
    expect(reports![0].full_text).toContain("Conversas: 5 (-50% vs 7 dias");
    await ok(db.from("client_notification_settings").delete().eq("client_id", client));
    clock = Date.now();
  });

  it("resumo geral da agência pode ser desativado sem afetar os demais avisos", async () => {
    const { runNotificationsForAllOrganizations } = await import("@/lib/notifications/job");
    const date = "2031-05-05";
    const data = { summary: { monitored: 1, counts: { CRITICAL: 0, BELOW: 0, INSUFFICIENT: 0, STALE: 0 } }, groups: [] };
    const { error } = await db.from("performance_reports").insert({ organization_id: ORG, report_date: date, revision: 1, status: "COMPLETE", reevaluation: false, data });
    expect(error?.message).toBeUndefined();
    const count = async () => (await db.from("notifications").select("id").eq("profile_id", USER).eq("dedupe_key", `summary:${date}`)).data!.length;
    const settings = (orgSummary: boolean) => db.from("notification_settings").upsert({ organization_id: ORG, config: { orgSummary } }, { onConflict: "organization_id" });
    await settings(false);
    await runNotificationsForAllOrganizations(new Date());
    expect(await count()).toBe(0);
    await settings(true);
    await runNotificationsForAllOrganizations(new Date());
    expect(await count()).toBe(1);
    await db.from("notification_settings").delete().eq("organization_id", ORG);
    await db.from("performance_reports").delete().eq("organization_id", ORG).eq("report_date", date);
  });

  it("o payload sai com cliente e valores; quem pede para ocultar recebe o motivo, não um aviso genérico", async () => {
    const client = crypto.randomUUID();
    await db.from("clients").insert({ id: client, organization_id: ORG, trade_name: "Cliente Teste Push" });
    await db.from("meta_marketing_alerts").insert({ organization_id: ORG, client_id: client, type: "SPEND_WITHOUT_RESULT", context_key: "g", severity: "CRITICAL", message: "Cliente Teste Push · Conversas: investimento de R$ 350,00 em 7 dias sem resultado." });
    const { testNotices } = await import("@/lib/intelligence/test-push");
    const { createNotifications, dispatch } = await import("@/lib/notifications/job");
    const deliver = async () => {
      const notices = await testNotices(db, ORG, { id: client, name: "Cliente Teste Push" }, "America/Fortaleza", new Date());
      sent.length = 0;
      await createNotifications(db, ORG, notices, [USER]);
      await dispatch(db, ORG, "America/Fortaleza", new Date(), send);
      return sent.filter((s) => s.endpoint.endsWith("/own") && s.data.url.includes(client)).map((s) => s.data).sort((a, b) => a.title.localeCompare(b.title));
    };
    const open = await deliver();
    expect(open.map((d) => d.title)).toEqual(["Cliente Teste Push | Campanha sem resultados", "Cliente Teste Push | Relatório diário"]);
    expect(open[0].body).toBe("Conversas: investimento de R$ 350,00 em 7 dias sem resultado.");
    open.forEach((d) => evidence("teste", d));

    await db.from("notification_preferences").upsert({ profile_id: USER, organization_id: ORG, hide_details: true }, { onConflict: "profile_id" });
    await new Promise((r) => setTimeout(r, 5));
    const hidden = await deliver();
    expect(hidden.map((d) => d.title).sort()).toEqual(["Campanha sem resultados", "Relatório diário"]);
    expect(hidden.every((d) => d.body.startsWith("Cliente e valores ocultos pela sua preferência."))).toBe(true);
    expect(JSON.stringify(hidden)).not.toMatch(/Cliente Teste Push|350/);
    await db.from("notification_preferences").delete().eq("profile_id", USER);
    await db.from("meta_marketing_alerts").delete().eq("client_id", client);
  });
});
