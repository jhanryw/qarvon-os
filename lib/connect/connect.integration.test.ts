// @vitest-environment node
// Motor completo contra Postgres/PostgREST descartáveis (E2E_ONLY=connect bash supabase/tests/e2e/run.sh). Graph API simulada.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
vi.mock("server-only", () => ({}));
import type { ConnectDatabase, Company, Connection, PhoneNumber } from "@/lib/connect/types";
import { GraphError, type Graph } from "@/lib/connect/graph";
import { dispatchQueue, enqueueMessage, type Deps } from "@/lib/connect/messaging";
import { completeOnboarding, openSession, requestSync, diagnose, disconnect } from "@/lib/connect/onboarding";
import { ingest, processWebhooks } from "@/lib/connect/webhooks";
import { upsertContact, setConsent, optOut, recordEvent, deleteContact } from "@/lib/connect/contacts";
import { syncTemplates } from "@/lib/connect/templates";
import { createCampaign, startCampaign, setCampaignState, processCampaigns, campaignReport } from "@/lib/connect/campaigns";
import { saveAutomation, processRuns, simulateAutomation } from "@/lib/connect/automations";
import { createApiKey, handleApi } from "@/lib/connect/api";
import { syncMembers, ensureIntegration, type MemberSource } from "@/lib/connect/integrations";
import { applyRetention } from "@/lib/connect/worker";

const URL_ = process.env.E2E_PROXY_URL, SK = process.env.E2E_SERVICE_KEY;
const ORG = "00000000-0000-0000-0000-000000000001", USER = "00000000-0000-4000-8000-0000000000a1";
Object.assign(process.env, { CONNECT_META_APP_ID: "999", CONNECT_META_APP_SECRET: "app-secret-test", CONNECT_ENCRYPTION_KEY: "test-encryption-key-not-a-secret-0123456789" });

describe.skipIf(!URL_ || !SK)("Qarvon Connect (banco descartável)", () => {
  const posts: Array<{ path: string; body: unknown }> = [];
  let failNext: GraphError | null = null;
  let wamid = 0;
  const graph: Graph = async <T,>(path: string, o: Parameters<Graph>[1] = {}) => {
    const method = o.method ?? "GET";
    if (method !== "GET") posts.push({ path, body: o.body });
    if (path === "debug_token") return { data: { is_valid: true, app_id: "999", scopes: ["whatsapp_business_management", "whatsapp_business_messaging"], granular_scopes: [{ scope: "whatsapp_business_management", target_ids: ["111", "112"] }] } } as T;
    if (path.endsWith("/phone_numbers")) return { data: [{ id: path.startsWith("111") ? "222" : "333", display_phone_number: path.startsWith("111") ? "+55 84 3000-0000" : "+55 11 3000-0000", verified_name: "Empresa" }] } as T;
    if (path === "222" || path === "333") return { is_on_biz_app: path === "222", platform_type: "CLOUD_API" } as T;
    if (path.endsWith("/subscribed_apps")) return (method === "GET" ? { data: [{ whatsapp_business_api_data: { id: "999" } }] } : { success: true }) as T;
    if (path.endsWith("/smb_app_data")) return { request_id: "req-1" } as T;
    if (path.endsWith("/message_templates")) return { data: [
      { id: "t1", name: "aviso", language: "pt_BR", category: "MARKETING", status: "APPROVED", components: [{ type: "BODY", text: "Olá {{1}}!" }] },
      { id: "t2", name: "lembrete", language: "pt_BR", category: "UTILITY", status: "APPROVED", components: [{ type: "BODY", text: "Vence {{1}}." }] }] } as T;
    if (path.endsWith("/messages")) {
      if (failNext) { const e = failNext; failNext = null; throw e; }
      return { messages: [{ id: `wamid.${++wamid}` }] } as T;
    }
    return { name: "Conta" } as T;
  };
  let deps: Deps; let db: Deps["db"]; let a: Company; let b: Company; let connection: Connection; let number: PhoneNumber;
  const sends = () => posts.filter((p) => p.path.endsWith("/messages")).length;
  const change = (waba: string, field: string, value: object) => ({ object: "whatsapp_business_account", entry: [{ id: waba, changes: [{ field, value }] }] });
  const meta = { metadata: { phone_number_id: "222" } };
  const receive = async (body: unknown) => { const r = await ingest(deps, body); await processWebhooks(deps, Date.now() + 20_000); return r; };
  const contactBy = async (company: Company, phone: string) => (await db.from("connect_contacts").select("*").eq("company_id", company.id).eq("phone", phone).single()).data!;
  const count = async (table: "connect_messages" | "connect_automation_runs", filter: Record<string, string>) =>
    (await db.from(table).select("*", { count: "exact", head: true }).match(filter)).count ?? 0;
  const tpl = async (name: string) => (await db.from("connect_templates").select("*").eq("company_id", a.id).eq("name", name).single()).data!;

  beforeAll(async () => {
    db = createClient<ConnectDatabase>(URL_!, SK!, { auth: { persistSession: false } });
    deps = { db, graph: () => graph, globalEnabled: true };
    await db.from("connect_companies").delete().eq("organization_id", ORG);
    const make = async (name: string) => (await db.from("connect_companies").insert({ organization_id: ORG, name, sending_enabled: true, test_mode: false, send_window_start: "00:00", send_window_end: "23:59", send_days: [0, 1, 2, 3, 4, 5, 6] }).select("*").single()).data!;
    a = await make("Proteção Veicular"); b = await make("Santtorini");
  });

  it("Embedded Signup v5: sessão de uso único, verificação de ativos e token cifrado", async () => {
    const state = await openSession(deps, a, USER);
    const input = { state, code: "codigo-de-troca-1", event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", data: { messaging_account_ids: ["111"], business_id: "5", is_on_biz_app: true } };
    const r = await completeOnboarding(deps, a, USER, input, async () => "EAAtoken-empresa-a");
    expect(r.connections).toHaveLength(1);
    await expect(completeOnboarding(deps, a, USER, input, async () => "x".repeat(10))).rejects.toThrow(/expirada|inválida/);
    connection = (await db.from("connect_connections").select("*").eq("company_id", a.id).single()).data!;
    number = (await db.from("connect_numbers").select("*").eq("company_id", a.id).single()).data!;
    expect(connection.status).toBe("CONNECTED");
    expect([number.is_on_biz_app, number.status]).toEqual([true, "ACTIVE"]);
    expect((await db.from("connect_connection_secrets").select("token_encrypted").single()).data!.token_encrypted).not.toContain("EAAtoken");
    expect(posts.some((p) => p.path.endsWith("/register"))).toBe(false);
  });

  it("não aceita ativo fora do token nem conta já usada por outra empresa", async () => {
    for (const [ids, expected] of [[["999999"], /não está entre os ativos/], [["111"], /outra empresa/]] as const) {
      const state = await openSession(deps, b, USER);
      await expect(completeOnboarding(deps, b, USER, { state, code: "codigo-de-troca-2", event: "FINISH", data: { messaging_account_ids: [...ids] } }, async () => "EAAtoken-b-xxxxx")).rejects.toThrow(expected);
    }
    expect((await db.from("connect_connections").select("id").eq("company_id", b.id)).data).toHaveLength(0);
  });

  it("Coexistence: contatos antes do histórico, uma vez só; histórico recusado fica registrado", async () => {
    await expect(requestSync(deps, number, "history")).rejects.toThrow(/contatos primeiro/);
    await requestSync(deps, number, "smb_app_state_sync");
    number = (await db.from("connect_numbers").select("*").eq("id", number.id).single()).data!;
    await expect(requestSync(deps, number, "smb_app_state_sync")).rejects.toThrow(/já foi solicitada/);
    await receive(change("111", "smb_app_state_sync", { ...meta, state_sync: [{ type: "contact", action: "add", contact: { full_name: "João Agenda", phone_number: "5584988887777" } }] }));
    expect((await contactBy(a, "5584988887777")).consent_marketing).toBe(false);
    await requestSync(deps, number, "history");
    number = (await db.from("connect_numbers").select("*").eq("id", number.id).single()).data!;
    await receive(change("111", "history", { ...meta, history: [{ metadata: { progress: 100 }, threads: [{ id: "5584988887777", messages: [
      { id: "h1", from: "5584988887777", timestamp: "1790000000", type: "text", text: { body: "antiga" } }, { id: "h2", from: "558430000000", timestamp: "1790000100", type: "text", text: { body: "resposta antiga" } }] }] }] }));
    const n = (await db.from("connect_numbers").select("*").eq("id", number.id).single()).data!;
    expect([n.sync_history_status, n.sync_contacts_status]).toEqual(["DONE", "DONE"]);
    expect(await count("connect_messages", { company_id: a.id, origin: "HISTORY", direction: "OUT" })).toBe(1);
    expect((await contactBy(a, "5584988887777")).last_inbound_at).toBeNull(); // histórico não abre janela
  });

  it("webhooks: duplicata ignorada, conta desconhecida descartada, status fora de ordem, echo do celular", async () => {
    const inbound = change("111", "messages", { ...meta, contacts: [{ wa_id: "558499990000", user_id: "BR.abc", profile: { name: "Maria" } }], messages: [{ id: "in.1", from: "558499990000", from_user_id: "BR.abc", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Oi" } }] });
    expect(await receive(inbound)).toEqual({ stored: 1, duplicates: 0 });
    expect(await receive(inbound)).toEqual({ stored: 0, duplicates: 1 });
    const maria = await contactBy(a, "5584999990000");
    expect([maria.bsuid, !!maria.last_inbound_at]).toEqual(["BR.abc", true]);
    await ingest(deps, change("424242", "messages", { messages: [] }));
    expect((await db.from("connect_webhook_events").select("status,payload").eq("waba_id", "424242").single()).data).toEqual({ status: "IGNORED", payload: null });

    const sent = await enqueueMessage(deps, a, { numberId: number.id, contact: maria, origin: "API", category: "SERVICE", dedupeKey: "d1", content: { type: "text", body: "Olá!" } });
    expect(sent.ok).toBe(true);
    await dispatchQueue(deps, Date.now() + 10_000, 0);
    const id = `wamid.${wamid}`;
    const status = (s: string) => change("111", "messages", { ...meta, statuses: [{ id, status: s, timestamp: String(Math.floor(Date.now() / 1000)), pricing: { billable: true } }] });
    await receive(status("read")); await receive(status("sent")); await receive(status("delivered"));
    expect((await db.from("connect_messages").select("status,delivered_at,read_at").eq("wamid", id).single()).data).toMatchObject({ status: "READ" });

    await receive(change("111", "smb_message_echoes", { ...meta, message_echoes: [{ id: "echo.1", from: "558430000000", to: "558499990000", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "do celular" } }] }));
    const conv = (await db.from("connect_conversations").select("*").eq("contact_id", maria.id).single()).data!;
    expect(new Date(conv.human_until!).getTime()).toBeGreaterThan(Date.now());
    const robot = await enqueueMessage(deps, a, { numberId: number.id, contact: maria, origin: "AUTOMATION", category: "SERVICE", dedupeKey: "d2", content: { type: "text", body: "robô" } });
    expect(robot).toMatchObject({ ok: false, reason: expect.stringMatching(/humano/) });
    // o echo de uma mensagem que nós enviamos não duplica
    await receive(change("111", "smb_message_echoes", { ...meta, message_echoes: [{ id, to: "558499990000", timestamp: "1790000000", type: "text", text: { body: "Olá!" } }] }));
    expect(await count("connect_messages", { company_id: a.id, wamid: id })).toBe(1);
  });

  it("falha de rede não reenvia; limite de vazão agenda nova tentativa; token revogado marca a conexão", async () => {
    const maria = await contactBy(a, "5584999990000");
    const send = async (key: string, error: GraphError) => {
      failNext = error;
      const r = await enqueueMessage(deps, a, { numberId: number.id, contact: maria, origin: "API", category: "SERVICE", dedupeKey: key, content: { type: "text", body: key } });
      const before = sends();
      await dispatchQueue(deps, Date.now() + 5_000, 0);
      expect(sends()).toBe(before + 1);
      return (await db.from("connect_messages").select("status,attempts,not_before").eq("id", r.ok ? r.message.id : "").single()).data!;
    };
    const info = (httpStatus: number | null, code: number | null) => new GraphError("x", { httpStatus, code, subcode: null, fbtraceId: null });
    expect((await send("net", info(null, null))).status).toBe("UNKNOWN");
    expect((await send("rate", info(429, 130429))).status).toBe("QUEUED");
    expect((await send("auth", info(401, 190))).status).toBe("FAILED");
    expect((await db.from("connect_connections").select("status").eq("id", connection.id).single()).data!.status).toBe("REVOKED");
    expect((await diagnose(deps, connection)).ok).toBe(true);
    await db.from("connect_messages").update({ status: "CANCELLED" }).eq("company_id", a.id).eq("status", "QUEUED");
  });

  it("campanha: rascunho não envia; consentimento, supressão, variável, pausa, cancelamento e duplicidade", async () => {
    await syncTemplates(deps, connection);
    const list = [["5584911110001", "Ana"], ["5584911110002", "Bia"], ["5584911110003", null], ["5584911110004", "Sem Consentimento"]] as const;
    for (const [phone, name] of list) {
      const { contact } = await upsertContact(deps, a, { phone: `+${phone}`, name, tags: ["camp"] });
      if (name !== "Sem Consentimento") await setConsent(deps, a, contact, "MARKETING", true, "TESTE", "formulário");
    }
    const segment = (await db.from("connect_segments").insert({ organization_id: ORG, company_id: a.id, name: "camp", definition: { op: "AND", rules: [{ field: "tags", op: "contains", value: "camp" }] } }).select("*").single()).data!;
    const input = { name: "Lançamento", number_id: number.id, template_id: (await tpl("aviso")).id, segment_id: segment.id, variables: { body: ["contact.name"] } };
    const c = await createCampaign(deps, a, input, USER);
    const before = sends();
    await processCampaigns(deps); await dispatchQueue(deps, Date.now() + 2_000, 0);
    expect(sends()).toBe(before);
    await startCampaign(deps, a, c.id);
    await expect(startCampaign(deps, a, c.id)).rejects.toThrow(/rascunho/);
    await processCampaigns(deps);
    await setCampaignState(deps, a, c.id, "pause");
    await dispatchQueue(deps, Date.now() + 2_000, 0);
    expect(sends()).toBe(before);
    await optOut(deps, a, await contactBy(a, "5584911110002"), "TESTE"); // sai antes do envio
    await setCampaignState(deps, a, c.id, "resume");
    await dispatchQueue(deps, Date.now() + 5_000, 0);
    await processCampaigns(deps);
    expect(sends()).toBe(before + 1);
    expect(await campaignReport(deps, a.id, c.id)).toMatchObject({ accepted: 1, skipped: 2 });
    expect((await db.from("connect_campaigns").select("status").eq("id", c.id).single()).data!.status).toBe("COMPLETED");

    const budget = await createCampaign(deps, a, { ...input, name: "Orçada", max_budget: 0.5, unit_cost: 0.4 }, USER);
    expect((await startCampaign(deps, a, budget.id)).recipients).toBe(1);
    await setCampaignState(deps, a, budget.id, "cancel");
    await processCampaigns(deps); await dispatchQueue(deps, Date.now() + 2_000, 0);
    expect(sends()).toBe(before + 1);
    await expect(createCampaign(deps, b, input, USER)).rejects.toThrow(/não encontrado/);
  });

  it("automação nasce desativada, é idempotente, não entra em ciclo e a simulação não envia", async () => {
    const lembrete = await tpl("lembrete");
    const def = { trigger: { type: "sale.confirmed" }, steps: [
      { type: "add_tag", tag: "comprou" },
      { type: "update_field", field: "relationship_status", value: "cliente" },
      { type: "send_template", numberId: number.id, templateId: lembrete.id, variables: { body: ["em breve"] } }] };
    const auto = await saveAutomation(deps, a, { name: "Pós-venda", definition: def }, USER);
    expect(auto.active).toBe(false);
    const ana = await contactBy(a, "5584911110001");
    await setConsent(deps, a, ana, "UTILITY", true, "TESTE", "x");
    const before = sends();
    const sim = await simulateAutomation(deps, a, auto.id, await contactBy(a, "5584911110001"));
    expect(JSON.stringify(sim)).toContain("Vence em breve");
    expect((await contactBy(a, "5584911110001")).tags).not.toContain("comprou");
    await db.from("connect_automations").update({ active: true }).eq("id", auto.id);
    expect((await recordEvent(deps, a, ana, { type: "sale.confirmed", external_id: "v1", data: { amount: 120.5 } })).duplicate).toBe(false);
    expect((await recordEvent(deps, a, ana, { type: "sale.confirmed", external_id: "v1", data: { amount: 120.5 } })).duplicate).toBe(true);
    await processRuns(deps, Date.now() + 10_000); await dispatchQueue(deps, Date.now() + 5_000, 0);
    expect(sends()).toBe(before + 1);
    const after = await contactBy(a, "5584911110001");
    expect([after.tags.includes("comprou"), after.purchase_count, Number(after.purchase_total)]).toEqual([true, 1, 120.5]);
    expect(await count("connect_automation_runs", { automation_id: auto.id, simulated: "false" })).toBe(1);
  });

  it("conector: paginação, dedupe e pagamento confirmado (fixtures; SGA real pendente)", async () => {
    const integration = await ensureIntegration(deps, a, "SGA");
    const member = (n: number) => ({ externalId: `m${n}`, name: `Associado ${n}`, phone: `+558497000000${n}`, status: "ativo", joinedAt: "2026-01-01", cancelledAt: null, dueAt: "2027-01-10", consultant: "Rui", unit: "Natal", region: "RN", vehicles: ["ABC1D23"], payments: [{ externalId: `p${n}`, dueAt: "2027-01-10", paidAt: "2026-12-20", amount: 100 }] });
    const source: MemberSource = { fetchPage: async (cursor) => (cursor ? { items: [member(2)], nextCursor: "fim", hasMore: false } : { items: [member(1)], nextCursor: "p2", hasMore: true }) };
    expect(await syncMembers(deps, a, integration, source)).toMatchObject({ status: "SUCCESS", received: 2, created: 2 });
    expect(await syncMembers(deps, a, { ...integration, cursor: null }, source)).toMatchObject({ created: 0, updated: 2 });
    expect((await db.from("connect_contact_events").select("id").eq("company_id", a.id).eq("type", "payment.confirmed")).data).toHaveLength(2);
  });

  it("API externa: chave por empresa, escopos, idempotência, isolamento e revogação", async () => {
    const key = await createApiKey(deps, a, "n8n", ["contacts:write", "messages:write", "messages:read"], USER);
    const keyB = await createApiKey(deps, b, "erp", ["contacts:write", "messages:read", "templates:read"], USER);
    const call = (token: string, method: string, path: string, body?: unknown, idem: string | null = null) => handleApi(deps, { method, path: path.split("/"), authorization: `Bearer ${token}`, body, idempotencyKey: idem });
    expect((await call("qc_" + "x".repeat(40), "GET", "templates")).status).toBe(401);
    expect((await call(key, "GET", "templates")).status).toBe(403);
    expect((await call(key, "POST", "contacts", { phone: "84 96666-5555", name: "Via API" })).status).toBe(201);
    const ana = await contactBy(a, "5584911110001");
    const msg = { contact_id: ana.id, template: { name: "lembrete", language: "pt_BR", variables: { body: ["hoje"] } } };
    expect((await call(key, "POST", "messages", msg)).status).toBe(422);
    const first = await call(key, "POST", "messages", msg, "pedido-1");
    const again = await call(key, "POST", "messages", msg, "pedido-1");
    expect([first.status, again.status]).toEqual([202, 200]);
    const id = (first.body as { id: string }).id;
    expect((await call(keyB, "GET", `messages/${id}`)).status).toBe(404);
    expect((await call(keyB, "POST", `contacts/${ana.id}/tags`, { tags: ["x"] })).status).toBe(404);
    expect((await call(keyB, "GET", "templates")).body).toEqual({ data: [] });
    await db.from("connect_api_keys").update({ revoked_at: new Date().toISOString() }).eq("company_id", a.id);
    expect((await call(key, "GET", `messages/${id}`)).status).toBe(401);
    await db.from("connect_messages").update({ status: "CANCELLED" }).eq("company_id", a.id).eq("status", "QUEUED");
  });

  it("exclusão preserva a supressão; retenção e desconexão apagam o que devem", async () => {
    const bia = await contactBy(a, "5584911110002");
    await deleteContact(deps, a, bia.id);
    const { contact } = await upsertContact(deps, a, { phone: "+5584911110002" });
    await setConsent(deps, a, contact, "MARKETING", true, "TESTE", "x");
    const blocked = await enqueueMessage(deps, a, { numberId: number.id, contact: await contactBy(a, "5584911110002"), origin: "API", category: "MARKETING", dedupeKey: "bia", content: { type: "template", name: "aviso", language: "pt_BR", components: [], preview: "x" } });
    expect(blocked).toMatchObject({ ok: false, reason: expect.stringMatching(/supressão/) });
    await applyRetention(deps);
    await receive(change("111", "account_update", { event: "PARTNER_REMOVED", waba_info: { waba_id: "111" }, disconnection_info: { reason: "ACCOUNT_DISCONNECTED" } }));
    expect((await db.from("connect_connections").select("status").eq("id", connection.id).single()).data!.status).toBe("DISCONNECTED");
    expect((await db.from("connect_connection_secrets").select("connection_id").eq("connection_id", connection.id)).data).toHaveLength(0);
    await disconnect(deps, a, connection, USER, "repetido");
  });
});
