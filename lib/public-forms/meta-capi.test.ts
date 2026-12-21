// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, sendMetaEvent } = vi.hoisted(() => ({ createAdminClient: vi.fn(), sendMetaEvent: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/integrations/meta/capi", () => ({ sendMetaEvent }));
const { dispatchFormMetaEvent, retryFailedFormMetaEvents } = await import("@/lib/public-forms/meta-capi");

interface Scenario { pixel?: string; events?: Record<string, boolean>; integrationPixel?: string; existing?: { id: string; status: string; attempts: number } | null }
let updates: Array<Record<string, unknown>>;
let inserts: Array<Record<string, unknown>>;

function setup(s: Scenario) {
  updates = []; inserts = [];
  createAdminClient.mockReturnValue({
    rpc: async () => ({ data: "TOKEN", error: null }),
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      const data = (): unknown => {
        if (table === "form_sessions") return { organization_id: "org1", session_key: "sess", form_version_id: "v1", attribution_last: { fbp: "fb.1", fbc: "fc.1" } };
        if (table === "public_form_versions") return { config: { tracking: s.pixel ? { metaPixelId: s.pixel, capiEvents: s.events } : undefined } };
        if (table === "meta_integrations") return { pixel_id: s.integrationPixel ?? s.pixel, active: true };
        if (table === "form_meta_events") return s.existing ?? null;
        if (table === "leads") return { whatsapp_normalized: "+5511999999999", email: null };
        return null;
      };
      Object.assign(chain, {
        select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
        insert: (v: Record<string, unknown>) => { inserts.push(v); return { select: () => ({ maybeSingle: async () => ({ data: { id: "row1" }, error: null }) }) }; },
        update: (v: Record<string, unknown>) => { updates.push(v); return { eq: async () => ({ error: null }) }; },
        maybeSingle: async () => ({ data: data(), error: null }),
      });
      return chain;
    },
  });
}

beforeEach(() => { process.env.FORMS_META_EVENTS_ENABLED = "true"; process.env.META_TOKEN_ENCRYPTION_KEY = "k"; sendMetaEvent.mockReset().mockResolvedValue({ ok: true, metaEventId: "t" }); });

describe("dispatchFormMetaEvent", () => {
  it("não envia nada com a flag global desligada", async () => {
    process.env.FORMS_META_EVENTS_ENABLED = "false"; setup({ pixel: "123456789", events: { lead: true } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("disabled");
    expect(sendMetaEvent).not.toHaveBeenCalled();
  });
  it("respeita a configuração individual por evento", async () => {
    setup({ pixel: "123456789", events: { lead: true } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "QUALIFIED" })).toBe("event-off");
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "SCHEDULED" })).toBe("event-off");
    expect(sendMetaEvent).not.toHaveBeenCalled();
  });
  it("isolamento: pixel do formulário diferente do da integração não usa o token da organização", async () => {
    setup({ pixel: "123456789", events: { lead: true }, integrationPixel: "999999999" });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("pixel-mismatch");
    expect(sendMetaEvent).not.toHaveBeenCalled();
  });
  it("envia com event_id determinístico (igual ao do navegador) e sem custom_data pessoal", async () => {
    setup({ pixel: "123456789", events: { lead: true } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("sent");
    const arg = sendMetaEvent.mock.calls[0][0];
    expect(arg).toMatchObject({ eventName: "Lead", eventId: "forms:identified:sess", pixelId: "123456789", customData: {}, fbp: "fb.1" });
    expect(inserts[0]).toMatchObject({ organization_id: "org1", event_id: "forms:identified:sess" });
    expect(updates.at(-1)).toMatchObject({ status: "SENT" });
  });
  it("deduplica: evento já SENT não é reenviado", async () => {
    setup({ pixel: "123456789", events: { lead: true }, existing: { id: "r", status: "SENT", attempts: 1 } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("already-sent");
    expect(sendMetaEvent).not.toHaveBeenCalled();
  });
  it("falha da Meta fica FAILED e permite nova tentativa", async () => {
    sendMetaEvent.mockResolvedValue({ ok: false, error: "boom" });
    setup({ pixel: "123456789", events: { schedule: true }, existing: { id: "r", status: "FAILED", attempts: 1 } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "SCHEDULED" })).toBe("failed");
    expect(updates.at(-1)).toMatchObject({ status: "FAILED", attempts: 2, last_error: "boom" });
  });
  it("Lead vai ao Pixel do formulário; QualifiedLead e Schedule usam o nome correto e só se habilitados", async () => {
    setup({ pixel: "123456789", events: { lead: true, qualified: true, schedule: true } });
    await dispatchFormMetaEvent({ leadId: "l", milestone: "QUALIFIED" });
    await dispatchFormMetaEvent({ leadId: "l", milestone: "SCHEDULED" });
    expect(sendMetaEvent.mock.calls.map((c) => [c[0].eventName, c[0].pixelId, c[0].eventId])).toEqual([
      ["QualifiedLead", "123456789", "forms:qualified:sess"],
      ["Schedule", "123456789", "forms:scheduled:sess"],
    ]);
  });
  it("preserva fbc e fbp da sessão de origem no envio", async () => {
    setup({ pixel: "123456789", events: { lead: true } });
    await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" });
    expect(sendMetaEvent.mock.calls[0][0]).toMatchObject({ fbc: "fc.1", fbp: "fb.1" });
  });
  it("integração Meta trocada depois: Pixel diferente do formulário NÃO recebe o evento (nem token usado)", async () => {
    setup({ pixel: "123456789", events: { lead: true }, integrationPixel: "555555555" });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("pixel-mismatch");
    expect(sendMetaEvent).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });
  it("limite de tentativas: após 5 falhas não chama a Meta de novo", async () => {
    setup({ pixel: "123456789", events: { lead: true }, existing: { id: "r", status: "FAILED", attempts: 5 } });
    expect(await dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).toBe("max-attempts");
    expect(sendMetaEvent).not.toHaveBeenCalled();
  });
  it("retry: reenvia só FAILED com menos de 5 tentativas e o mesmo event_id (sem duplicar)", async () => {
    const rows = [
      { organization_id: "org1", lead_id: "l1", milestone: "IDENTIFIED", attempts: 2 },
      { organization_id: "org1", lead_id: "l2", milestone: "SCHEDULED", attempts: 5 },
      { organization_id: "org1", lead_id: null, milestone: "QUALIFIED", attempts: 0 },
    ];
    setup({ pixel: "123456789", events: { lead: true, schedule: true }, existing: { id: "r", status: "FAILED", attempts: 2 } });
    const client = createAdminClient();
    let listed = false;
    createAdminClient.mockReturnValue({ ...client, from: (t: string) => {
      if (t === "form_meta_events" && !listed) { listed = true; return { select: () => ({ eq: () => ({ limit: async () => ({ data: rows }) }) }) }; }
      return client.from(t);
    } });
    const out = await retryFailedFormMetaEvents(10);
    expect(out).toEqual([{ organizationId: "org1", processed: 1 }]);
    expect(sendMetaEvent).toHaveBeenCalledTimes(1);
    expect(sendMetaEvent.mock.calls[0][0].eventId).toBe("forms:identified:sess");
  });
  it("falha de envio nunca lança (não derruba o fluxo de resposta/lead)", async () => {
    sendMetaEvent.mockRejectedValue(new Error("rede"));
    setup({ pixel: "123456789", events: { lead: true } });
    await expect(dispatchFormMetaEvent({ leadId: "l", milestone: "IDENTIFIED" })).resolves.toBe("failed");
  });
});
