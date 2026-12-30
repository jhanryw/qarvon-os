import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppClient } from "@/lib/whatsapp/client";
import { readWhatsAppConfig } from "@/lib/whatsapp/config";
import { WhatsAppApiError } from "@/lib/whatsapp/errors";
import { sendTestTemplate } from "@/lib/whatsapp/service";
import { buildCreateTemplatePayload, createTemplateSchema, normalizeTemplate, renderBody } from "@/lib/whatsapp/templates";

vi.mock("server-only", () => ({}));
const tenant = vi.hoisted(() => ({ role: "ADMIN", organizationId: "org-1" }));
vi.mock("@/lib/auth/tenant-context", () => ({
  getTenantContext: async () => ({ profile: { id: "user-1", role: tenant.role }, organization: {}, organizationId: tenant.organizationId }),
}));

const env = {
  WHATSAPP_ACCESS_TOKEN: "secret-token",
  WHATSAPP_PHONE_NUMBER_ID: "111",
  WHATSAPP_BUSINESS_ACCOUNT_ID: "222",
  WHATSAPP_ORGANIZATION_ID: "org-1",
  WHATSAPP_TEST_RECIPIENT: "+55 (84) 99999-0000",
};
const config = readWhatsAppConfig(env);
const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const accepted = { contacts: [{ wa_id: "558499990000" }], messages: [{ id: "wamid.ABC" }] };
const input = { recipient: "5584999990000", templateName: "hello_world", language: "en_US" };
const deps = (fetchImpl: typeof fetch, record = vi.fn().mockResolvedValue(true)) => ({
  config, organizationId: "org-1", userId: "user-1", record, client: new WhatsAppClient(config.connection!, fetchImpl),
});

describe("configuração", () => {
  it("normaliza destinatários, usa v25.0 e lista o que falta só pelo nome", () => {
    expect(config.testRecipients).toEqual(["5584999990000"]);
    expect(config.connection?.apiVersion).toBe("v25.0");
    expect(config.missing).toEqual([]);
    const empty = readWhatsAppConfig({ WHATSAPP_PHONE_NUMBER_ID: "1/../x" });
    expect(empty.connection).toBeNull();
    expect(empty.missing).toContain("WHATSAPP_ACCESS_TOKEN");
    expect(empty.missing).toContain("WHATSAPP_PHONE_NUMBER_ID");
  });
});

describe("envio", () => {
  it("envia como no curl oficial, com token só no header, e grava o wamid", async () => {
    const fetchImpl = reply(200, accepted);
    const record = vi.fn().mockResolvedValue(true);
    const result = await sendTestTemplate(input, deps(fetchImpl, record));
    expect(result).toMatchObject({ success: true, messageId: "wamid.ABC", recorded: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v25.0/111/messages");
    expect(init.headers.Authorization).toBe("Bearer secret-token");
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: "whatsapp", to: "5584999990000", type: "template",
      template: { name: "hello_world", language: { code: "en_US" } },
    });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ status: "ACCEPTED", meta_message_id: "wamid.ABC", organization_id: "org-1" }));
  });

  it("recusa destinatário fora da lista sem chamar a Meta", async () => {
    const fetchImpl = reply(200, accepted);
    const result = await sendTestTemplate({ ...input, recipient: "5511988887777" }, deps(fetchImpl));
    expect(result.success).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("devolve e registra o erro real da Meta, sem vazar o token e sem repetir o envio", async () => {
    const fetchImpl = reply(400, { error: { message: "bad secret-token", code: 131030, fbtrace_id: "T1" } });
    const record = vi.fn().mockResolvedValue(true);
    const result = await sendTestTemplate(input, deps(fetchImpl, record));
    expect(result).toMatchObject({ success: false, meta: { code: 131030, httpStatus: 400, fbtraceId: "T1" } });
    expect(JSON.stringify([result, record.mock.calls])).not.toContain("secret-token");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ status: "FAILED", error_code: 131030 }));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("trata queda de rede e resposta sem ID como falha", async () => {
    const down = vi.fn().mockRejectedValue(new Error("ECONNRESET secret-token")) as unknown as typeof fetch;
    const offline = await sendTestTemplate(input, deps(down));
    expect(offline.success).toBe(false);
    expect(JSON.stringify(offline)).not.toContain("secret-token");
    expect((await sendTestTemplate(input, deps(reply(200, {})))).success).toBe(false);
  });

  it("não transforma envio aceito em falha quando o histórico não grava", async () => {
    const result = await sendTestTemplate(input, deps(reply(200, accepted), vi.fn().mockResolvedValue(false)));
    expect(result).toMatchObject({ success: true, recorded: false });
  });
});

describe("templates", () => {
  it("lista paginando por cursor e marca o que não dá para enviar", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [{ name: "a", components: [{ type: "BODY", text: "Oi {{1}}!" }] }], paging: { next: "https://evil.example", cursors: { after: "c1" } } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [{ name: "b", components: [{ type: "HEADER", format: "IMAGE" }] }] }) });
    const list = await new WhatsAppClient(config.connection!, fetchImpl as unknown as typeof fetch).listTemplates();
    expect(list.map((t) => [t.name, t.variableCount, t.sendable])).toEqual([["a", 1, true], ["b", 0, false]]);
    expect(String(fetchImpl.mock.calls[1][0])).toMatch(/^https:\/\/graph\.facebook\.com\/v25\.0\/222\/message_templates.*after=c1/);
  });

  it("detecta número que não é da conta configurada", async () => {
    const owns = (ids: string[]) => new WhatsAppClient(config.connection!, reply(200, { data: ids.map((id) => ({ id })) })).accountOwnsPhoneNumber();
    await expect(owns(["111"])).resolves.toBe(true);
    await expect(owns(["999"])).resolves.toBe(false);
  });

  it("falha com mensagem da Meta ao criar", async () => {
    const client = new WhatsAppClient(config.connection!, reply(400, { error: { message: "exists", code: 100, error_subcode: 2388024 } }));
    await expect(client.createTemplate({})).rejects.toBeInstanceOf(WhatsAppApiError);
  });

  it("valida nome e variáveis e monta o payload com exemplos", () => {
    const base = { name: "confirmacao", language: "pt_BR", category: "UTILITY", body: "Olá {{1}}, tudo certo.", examples: ["Ana"] };
    expect(buildCreateTemplatePayload(createTemplateSchema.parse(base)).components[0]).toEqual({ type: "BODY", text: base.body, example: { body_text: [["Ana"]] } });
    for (const bad of [{ name: "Com Espaço" }, { body: "Olá {{2}}." }, { body: "{{1}} olá." }, { body: "Olá {{nome}}.", examples: [] }, { examples: [] }]) {
      expect(createTemplateSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
    expect(renderBody("Oi {{1}} e {{2}}", ["Ana"])).toBe("Oi Ana e {{2}}");
    expect(normalizeTemplate({ rejected_reason: "NONE" }).rejectedReason).toBeNull();
  });
});

describe("autorização", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    tenant.role = "ADMIN";
    tenant.organizationId = "org-1";
  });

  it("libera só ADMIN da organização dona da conexão", async () => {
    const { requireWhatsAppAccess } = await import("@/lib/whatsapp/access");
    await expect(requireWhatsAppAccess()).resolves.toMatchObject({ organizationId: "org-1" });
    for (const role of ["SALES", "PRODUCTION"]) {
      tenant.role = role;
      await expect(requireWhatsAppAccess()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    tenant.role = "ADMIN";
    tenant.organizationId = "org-2";
    await expect(requireWhatsAppAccess()).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.stubEnv("WHATSAPP_ORGANIZATION_ID", "");
    await expect(requireWhatsAppAccess()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("as server actions recusam quem não tem acesso, sem chamar a Meta", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    tenant.role = "SALES";
    const { sendTestMessageAction, createTemplateAction } = await import("@/lib/whatsapp/actions");
    expect((await sendTestMessageAction(input)).success).toBe(false);
    expect((await createTemplateAction({})).success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
