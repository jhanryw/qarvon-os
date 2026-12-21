import { describe, expect, it } from "vitest";
import { listStaticForms } from "@/lib/public-forms/forms";
import { blankForm } from "@/lib/public-forms/template";
import { capiPixelError, qualificationCriteria, validateForPublish } from "@/lib/public-forms/publish-validation";
import { evaluateAnswers } from "@/lib/public-forms/evaluate";
import { buildWebhookPayload } from "@/lib/public-forms/webhook/payload";
import { webhookPayloadSchema } from "@/lib/public-forms/validation/webhookPayload";
import { createInitialContext, transition } from "@/lib/public-forms/machine/formMachine";
import type { FormConfig } from "@/lib/public-forms/forms";
import { can } from "@/lib/auth/permissions";

const HOSTS = ["cal.com"];
const clone = <T,>(v: T): T => structuredClone(v);

describe("validação de publicação", () => {
  it("os 3 formulários importados e o esqueleto novo são publicáveis", () => {
    for (const f of listStaticForms()) expect(validateForPublish(clone(f), HOSTS).ok, f.slug).toBe(true);
    expect(validateForPublish(blankForm("novo", "Novo"), HOSTS).ok).toBe(true);
  });
  it("exige nome e WhatsApp (sem eles o lead não é criado)", () => {
    const noWa = blankForm("n", "N"); noWa.questions = noWa.questions.filter((q) => q.id !== "whatsapp");
    expect(validateForPublish(noWa, HOSTS).ok).toBe(false);
    const noName = blankForm("n", "N"); noName.questions = noName.questions.filter((q) => q.id !== "name");
    expect(validateForPublish(noName, HOSTS).ok).toBe(false);
  });
  it("bloqueia configurações inválidas", () => {
    const b = (fn: (c: FormConfig) => void) => { const c = blankForm("n", "N"); fn(c); return validateForPublish(c, HOSTS); };
    expect(b((c) => { c.questions = []; }).ok).toBe(false);
    expect(b((c) => { c.questions.push({ ...c.questions[0] }); }).ok).toBe(false); // id repetido
    expect(b((c) => { c.questions[1].id = "telefone"; }).ok).toBe(false);
    expect(b((c) => { c.questions.push({ id: "q_a", type: "choice", question: "Q", options: [{ label: "A", value: "a", disqualifies: true }] }); }).ok).toBe(false); // tudo desqualifica + sem motivo
    expect(b((c) => { c.scheduling = { mode: "external", url: "http://evil.example/x" }; }).ok).toBe(false);
    expect(b((c) => { c.scheduling = { mode: "external", url: "https://evil.example/x" }; }).ok).toBe(false);
    expect(b((c) => { c.scheduling = { mode: "external", url: "https://cal.com/qarvon" }; }).ok).toBe(true);
  });
  it("lista os critérios de desqualificação", () => {
    const sofa = listStaticForms().find((f) => f.slug === "sofa")!;
    expect(qualificationCriteria(sofa).some((c) => c.includes("revenue_below_30000"))).toBe(true);
  });
});

describe("perguntas criadas no editor", () => {
  const cfg = (() => {
    const c = blankForm("novo", "Novo");
    c.questions.push({ id: "q_cidade", type: "text", question: "Cidade", minLength: 2, maxLength: 100 });
    c.questions.push({ id: "q_porte", type: "choice", question: "Porte", options: [{ label: "Grande", value: "grande" }, { label: "Micro", value: "micro", disqualifies: true, disqualificationReason: "porte_micro" }] });
    return c;
  })();
  function run(porte: string) {
    let ctx = transition(createInitialContext(), { type: "START" }, cfg.questions);
    const answers: Array<[string, unknown]> = [["name", "Ana Teste"], ["whatsapp", { country: "BR", countryCode: "55", nationalNumber: "11987654321", e164: "+5511987654321", display: "x" }], ["q_cidade", "Recife"], ["q_porte", porte]];
    for (const [id, value] of answers) ctx = transition(ctx, { type: "ANSWER", questionId: id, value: value as never }, cfg.questions);
    return ctx;
  }
  const payloadOf = (ctx: ReturnType<typeof run>) => buildWebhookPayload({ form: cfg, context: ctx, sessionId: "s", startedAt: new Date().toISOString(), tracking: { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, fbclid: null, gclid: null, ttclid: null, fbp: null, fbc: null, referrer: null, landing_page: null } as never, eventType: "form_progress", pageUrl: "x" });
  it("viajam em answers.custom, passam no contrato e são recalculadas no servidor", () => {
    const ok = payloadOf(run("grande"));
    expect(webhookPayloadSchema.safeParse(ok).success).toBe(true);
    expect(ok.answers.custom).toEqual({ q_cidade: "Recife", q_porte: "grande" });
    expect(evaluateAnswers(cfg, ok as never).status).toBe("qualified");
    const bad = payloadOf(run("micro"));
    const ev = evaluateAnswers(cfg, bad as never);
    expect([ev.status, ev.reason]).toEqual(["disqualified", "porte_micro"]);
  });
});

describe("permissões", () => {
  it("só ADMIN gerencia; ADMIN e SALES veem respostas", () => {
    expect(can("ADMIN", "forms.manage")).toBe(true);
    expect(can("SALES", "forms.manage")).toBe(false);
    expect(can("SALES", "forms.responses")).toBe(true);
    expect(can("PRODUCTION", "forms.responses")).toBe(false);
  });
});

describe("trava do Pixel para eventos de servidor", () => {
  const PX = "1234567890123456";
  it("aceita integração ativa com o mesmo Pixel, inclusive com espaços", () => {
    expect(capiPixelError(PX, { pixel_id: PX, active: true })).toBeNull();
    expect(capiPixelError(PX, { pixel_id: ` ${PX}\n`, active: true })).toBeNull();
  });
  it("diferencia consulta falha, integração ausente, inativa e Pixel divergente", () => {
    expect(capiPixelError(PX, null)).toMatch(/consultar/);
    expect(capiPixelError(PX, { pixel_id: null, active: false })).toMatch(/não há Pixel/);
    expect(capiPixelError(PX, { pixel_id: PX, active: false })).toMatch(/inativa/);
    expect(capiPixelError(PX, { pixel_id: "9999999999999999", active: true })).toMatch(/diferente/);
  });
});
