// @vitest-environment node
// Regras puras do Connect.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { normalizePhone } from "@/lib/connect/phone";
import { encrypt, decrypt } from "@/lib/connect/crypto";
import { checkSend, type SendCheck } from "@/lib/connect/guard";
import { GraphError, createGraph } from "@/lib/connect/graph";
import { connectEnv } from "@/lib/connect/env";
import { matches, rfm, type Group } from "@/lib/connect/segments";
import { buildSendParameters, templateSchema, buildComponents } from "@/lib/connect/templates";
import { previewImport } from "@/lib/connect/contacts";
import { verifySignature, splitChanges, textOf } from "@/lib/connect/webhooks";
import { hmac } from "@/lib/connect/crypto";
import { inventsFacts, isOptOutText, parseAnswer } from "@/lib/connect/ai";
import { assertPublicUrl } from "@/lib/connect/outbound";
import { dateTriggerKey } from "@/lib/connect/automations";
import { budgetCap } from "@/lib/connect/campaigns";
import type { Contact } from "@/lib/connect/types";

const contact = (over: Partial<Contact> = {}) => ({
  id: "c1", company_id: "e", phone: "5584999990000", bsuid: null, name: "Maria Silva", source: "MANUAL", tags: ["vip"], custom_fields: { plano: "Ouro" },
  consent_marketing: true, consent_utility: true, opted_out_at: null, last_inbound_at: null, purchase_count: 4, purchase_total: 500, last_purchase_at: "2026-10-01T00:00:00Z",
  due_at: "2027-01-05", birth_date: "1990-12-30", joined_at: "2026-11-30", cancelled_at: null, ...over,
}) as unknown as Contact;

describe("telefone", () => {
  it("unifica formatos brasileiros, com e sem nono dígito", () => {
    for (const v of ["(84) 99999-0000", "+55 84 99999-0000", "558499990000", "5584999990000"]) expect(normalizePhone(v)).toBe("5584999990000");
    expect(normalizePhone("+1 415 555 0100")).toBe("14155550100");
    expect(normalizePhone("123")).toBeNull();
  });
});

describe("cifra", () => {
  const key = "k".repeat(40);
  it("decifra só no mesmo contexto e nunca guarda o texto em claro", () => {
    const box = encrypt("EAAsegredo", "token:empresa1:x", key);
    expect(box).not.toContain("EAAsegredo");
    expect(decrypt(box, "token:empresa1:x", key)).toBe("EAAsegredo");
    expect(() => decrypt(box, "token:empresa2:x", key)).toThrow();
    expect(() => decrypt(box, "token:empresa1:x", "z".repeat(40))).toThrow();
  });
  it("recusa chave curta", () => expect(() => encrypt("a", "b", "curta")).toThrow(/32/));
});

describe("travas de envio", () => {
  const company: SendCheck["company"] = { sending_enabled: true, emergency_stop: false, test_mode: false, test_recipients: [], timezone: "America/Fortaleza", send_window_start: "08:00", send_window_end: "20:00", send_days: [1, 2, 3, 4, 5, 6], marketing_cap_count: 2, marketing_cap_days: 7 };
  const now = new Date("2026-12-30T15:00:00Z"); // quarta 12h local
  const base: SendCheck = { globalEnabled: true, company, contact: contact(), category: "MARKETING", origin: "CAMPAIGN", suppressed: false, recentMarketing: 0, now };
  const reason = (over: Partial<SendCheck>) => { const v = checkSend({ ...base, ...over }); return v.ok ? "ok" : v.reason; };
  it("libera o caso completo e bloqueia cada trava", () => {
    expect(reason({})).toBe("ok");
    expect(reason({ globalEnabled: false })).toMatch(/servidor/);
    expect(reason({ company: { ...company, emergency_stop: true } })).toMatch(/emergência/);
    expect(reason({ company: { ...company, sending_enabled: false } })).toMatch(/desativados/);
    expect(reason({ company: { ...company, test_mode: true } })).toMatch(/teste/);
    expect(reason({ suppressed: true })).toMatch(/supressão/);
    expect(reason({ contact: contact({ consent_marketing: false }) })).toMatch(/autorização/);
    expect(reason({ contact: contact({ opted_out_at: "2026-01-01" }) })).toMatch(/descadastrado/);
    expect(reason({ recentMarketing: 2 })).toMatch(/frequência/);
    expect(reason({ category: "SERVICE" })).toMatch(/24 h/);
  });
  it("fora do horário adia para a próxima janela", () => {
    const v = checkSend({ ...base, now: new Date("2026-12-31T01:00:00Z") });
    expect(v.ok).toBe(false);
    expect(!v.ok && v.retryAt?.toISOString()).toBe("2026-12-31T11:00:00.000Z");
  });
  it("robô não fala por cima de humano; pessoa responde suprimido dentro da janela", () => {
    const open = contact({ last_inbound_at: now.toISOString() });
    expect(reason({ category: "SERVICE", origin: "AI", contact: open, humanUntil: "2027-01-01T00:00:00Z" })).toMatch(/humano/);
    expect(reason({ category: "SERVICE", origin: "INBOX", contact: open, suppressed: true })).toBe("ok");
  });
});

describe("cliente Graph", () => {
  const env = connectEnv({ CONNECT_META_APP_SECRET: "appsecret123", META_GRAPH_API_BASE: "https://evil.example" });
  it("ignora base que não seja local e não vaza token no erro", async () => {
    expect(env.graphBase).toBe("https://graph.facebook.com");
    const g = createGraph("tok-secreto", (async () => new Response(JSON.stringify({ error: { message: "bad tok-secreto appsecret123", code: 190 } }), { status: 401 })) as typeof fetch, env);
    const error = await g("x").catch((e) => e as GraphError);
    expect(error).toBeInstanceOf(GraphError);
    expect((error as GraphError).message).not.toMatch(/tok-secreto|appsecret123/);
    expect((error as GraphError).authFailed).toBe(true);
  });
  it("distingue recusa temporária de resultado incerto", () => {
    const e = (httpStatus: number | null, code: number | null) => new GraphError("x", { httpStatus, code, subcode: null, fbtraceId: null });
    expect([e(429, 130429).retryable, e(429, 130429).ambiguous]).toEqual([true, false]);
    expect([e(null, null).retryable, e(null, null).ambiguous]).toEqual([false, true]);
    expect(e(503, null).ambiguous).toBe(true);
    expect([e(400, 131049).retryable, e(400, 131049).ambiguous]).toEqual([false, false]);
  });
});

describe("segmentos", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const g = (op: "AND" | "OR", ...rules: Group["rules"]): Group => ({ op, rules });
  it("combina AND/OR", () => {
    expect(matches(contact(), g("AND", { field: "tags", op: "contains", value: "VIP" }, { field: "purchase_total", op: "gte", value: 500 }), now)).toBe(true);
    expect(matches(contact(), g("AND", { field: "days_since_purchase", op: "gt", value: 60 }, g("OR", { field: "custom.plano", op: "eq", value: "prata" }, { field: "days_until_due", op: "lte", value: 7 })), now)).toBe(true);
    expect(matches(contact(), g("AND", { field: "cancelled_at", op: "not_empty" }), now)).toBe(false);
  });
  it("grupo vazio não seleciona ninguém", () => expect(matches(contact(), g("AND"), now)).toBe(false));
  it("RFM", () => expect(rfm(contact(), now)).toEqual({ r: 3, f: 3, m: 3 }));
});

describe("templates", () => {
  const t = { category: "UTILITY", components: buildComponents(templateSchema.parse({ name: "a_b", language: "pt_BR", category: "UTILITY", body: "Olá {{1}}, vence {{2}}.", examples: ["Ana", "01/01"] })) as never };
  it("monta parâmetros e recusa variável vazia", () => {
    const ok = buildSendParameters(t, { body: ["contact.name", "contact.due_at"] }, contact());
    expect(ok.ok && ok.preview).toBe("Olá Maria, vence 05/01/2027.");
    expect(buildSendParameters(t, { body: ["contact.name", "contact.due_at"] }, contact({ due_at: null })).ok).toBe(false);
  });
  it("valida regras da Meta", () => {
    expect(templateSchema.safeParse({ name: "x", language: "pt_BR", category: "UTILITY", body: "{{1}} começa", examples: ["a"] }).success).toBe(false);
    expect(templateSchema.safeParse({ name: "X y", language: "pt_BR", category: "UTILITY", body: "oi" }).success).toBe(false);
    expect(buildComponents(templateSchema.parse({ name: "otp", language: "pt_BR", category: "AUTHENTICATION" }))[2].buttons?.[0].type).toBe("OTP");
  });
});

describe("CSV", () => {
  it("prévia com deduplicação, campos extras e erros por linha", () => {
    const r = previewImport('Nome;Telefone;Vencimento;Placa\n"Ana; B";(84) 99999-0000;05/01/2027;ABC1D23\nAna;+5584999990000;;\nSem;12;;');
    expect([r.valid, r.invalid, r.duplicates]).toEqual([1, 1, 1]);
    expect(r.rows[0].input).toMatchObject({ name: "Ana; B", phone: "5584999990000", due_at: "2027-01-05", custom_fields: { placa: "ABC1D23" } });
  });
});

describe("webhooks, IA, URLs e gatilhos", () => {
  it("assinatura sobre o corpo cru", () => {
    const raw = '{"a":"\\u00e9"}';
    expect(verifySignature(raw, `sha256=${hmac(raw, "s")}`, "s")).toBe(true);
    expect(verifySignature(raw + " ", `sha256=${hmac(raw, "s")}`, "s")).toBe(false);
    expect(verifySignature(raw, null, "s")).toBe(false);
    expect(verifySignature(raw, `sha256=${hmac(raw, "")}`, "")).toBe(false);
  });
  it("separa mudanças e ignora outros objetos", () => {
    expect(splitChanges({ object: "page", entry: [] })).toEqual([]);
    expect(splitChanges({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: {} }] }] })).toHaveLength(1);
    expect(textOf({ id: "x", image: { caption: "foto" } })).toBe("foto");
  });
  it("opt-out determinístico só com mensagem inequívoca", () => {
    expect(isOptOutText("SAIR")).toBe(true);
    expect(isOptOutText("Parar.")).toBe(true);
    expect(isOptOutText("vou sair de casa agora")).toBe(false);
  });
  it("IA: não aceita números que não estão na base", () => {
    expect(inventsFacts("Custa R$ 99,90", "Plano: R$ 99,90 por mês")).toBe(false);
    expect(inventsFacts("Custa R$ 79,90", "Plano: R$ 99,90")).toBe(true);
    expect(inventsFacts("Cobre 100% da FIPE", "cobertura parcial")).toBe(true);
    expect(parseAnswer("texto solto")).toBeNull();
    expect(parseAnswer('```json\n{"intent":"duvida","reply":"oi","handoff":false}\n```')?.intent).toBe("duvida");
  });
  it("bloqueia destinos internos em webhooks de saída", () => {
    for (const u of ["http://a.com", "https://localhost/x", "https://127.0.0.1", "https://10.0.0.1", "https://db.internal", "https://user:p@a.com", "https://[::1]/"]) expect(() => assertPublicUrl(u)).toThrow();
    expect(assertPublicUrl("https://n8n.exemplo.com/hook").hostname).toBe("n8n.exemplo.com");
  });
  it("gatilhos por data", () => {
    const base = { days: 0, time: "09:00", weekdays: [] as number[] };
    expect(dateTriggerKey({ ...base, type: "birthday" }, contact(), "2026-12-30")).toBe("birthday:c1:2026");
    expect(dateTriggerKey({ ...base, type: "join_date", days: 30 }, contact(), "2026-12-30")).toBe("join:c1:2026-12-30");
    expect(dateTriggerKey({ ...base, type: "due_date", days: 6 }, contact(), "2026-12-30")).toBe("due:c1:2027-01-05");
    expect(dateTriggerKey({ ...base, type: "due_date", days: 6 }, contact({ cancelled_at: "2026-12-01" }), "2026-12-30")).toBeNull();
  });
  it("orçamento limita destinatários", () => expect(budgetCap({ max_recipients: 1000, max_budget: 10, unit_cost: 0.35 })).toBe(28));
});
