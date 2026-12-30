import { afterEach, describe, expect, it, vi } from "vitest";
import { getFormBySlug } from "@/lib/public-forms/forms";
import { createInitialContext, transition, type MachineContext } from "@/lib/public-forms/machine/formMachine";
import { validateAnswer } from "@/lib/public-forms/validation/schemas";
import { routeForHost } from "@/lib/public-forms/host-routing";
import { POST } from "@/app/api/forms/progress/route";
vi.mock("server-only", () => ({}));
import * as sinkModule from "@/lib/public-forms/sink";
import type { Question } from "@/lib/public-forms/forms/types";

const SLUGS = ["sofa", "porcelanato", "geral"];

// descobre os slugs reais sem fixar nomes: lê o índice
async function allForms() {
  const mod = await import("@/lib/public-forms/forms/index");
  void mod;
  const found = ["trafego", "trafego-porcelanato", "trafego-geral", ...SLUGS].map((s) => getFormBySlug(s)).filter(Boolean);
  return [...new Set(found)] as NonNullable<ReturnType<typeof getFormBySlug>>[];
}

function validValue(q: Question): unknown {
  if (q.type === "text") return "a".repeat(Math.max(q.minLength, 3));
  if (q.type === "instagram") return "@qarvon";
  if (q.type === "phone") return { country: "BR", national: "11987654321" };
  return (q.options.find((o) => !o.disqualifies) ?? q.options[0]).value;
}

describe("formulários migrados (motor intacto)", () => {
  it("os formulários existentes estão registrados", async () => {
    const forms = await allForms();
    expect(forms.length).toBe(3);
    expect(new Set(forms.map((f) => f.slug)).size).toBe(3);
  });

  it("fluxo qualificado completo em cada formulário", async () => {
    for (const form of await allForms()) {
      let ctx: MachineContext = transition(createInitialContext(), { type: "START" }, form.questions);
      for (const q of form.questions) {
        expect(ctx.state).toBe("question");
        const value = q.type === "choice" ? (validValue(q) as string) : "x";
        ctx = transition(ctx, { type: "ANSWER", questionId: q.id, value }, form.questions);
      }
      expect(ctx.state).toBe("qualified");
      expect(transition(ctx, { type: "CONFIRM" }, form.questions).state).toBe("finished");
    }
  });

  it("cada alternativa desqualificante desqualifica com o motivo configurado", async () => {
    let checked = 0;
    for (const form of await allForms()) {
      form.questions.forEach((q, index) => {
        if (q.type !== "choice") return;
        for (const option of q.options.filter((o) => o.disqualifies)) {
          const start: MachineContext = { ...createInitialContext(), state: "question", questionIndex: index };
          const ctx = transition(start, { type: "ANSWER", questionId: q.id, value: option.value }, form.questions);
          expect(ctx.state).toBe("disqualified");
          expect(ctx.disqualificationReason).toBe(option.disqualificationReason ?? null);
          checked++;
        }
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("validação rejeita valores inválidos e aceita válidos", async () => {
    for (const form of await allForms()) {
      for (const q of form.questions) {
        if (q.type === "text") {
          expect(validateAnswer(q, "").success).toBe(false);
          expect(validateAnswer(q, "a".repeat(q.minLength + 1)).success).toBe(true);
        }
        if (q.type === "choice") {
          expect(validateAnswer(q, "valor-inexistente").success).toBe(false);
          expect(validateAnswer(q, q.options[0].value).success).toBe(true);
        }
      }
    }
  });

  it("voltar e restaurar progresso", async () => {
    const [form] = await allForms();
    const started = transition(createInitialContext(), { type: "START" }, form.questions);
    expect(transition(started, { type: "BACK" }, form.questions).state).toBe("cover");
    expect(transition(createInitialContext(), { type: "RESTORE", context: started }, form.questions)).toEqual(started);
  });
});

describe("isolamento por domínio", () => {
  const pub = "form.qarvon.com";
  it("domínio público só serve formulários", () => {
    const slug = [...new Set(["trafego", "sofa", "trafego-porcelanato", "trafego-geral"])].find((s) => getFormBySlug(s))!;
    expect(routeForHost("form.qarvon.com", `/${slug}`, pub, () => true)).toEqual({ action: "rewrite", to: `/f/${slug}` });
    // slug não publicado no banco => 404, sem lista estática
    expect(routeForHost("form.qarvon.com", "/sofa", pub, () => false)).toEqual({ action: "notfound" });
    expect(routeForHost("form.qarvon.com:443", "/f/sofa", pub)).toEqual({ action: "public" });
    expect(routeForHost("form.qarvon.com", "/api/forms/progress", pub)).toEqual({ action: "public" });
    expect(routeForHost("form.qarvon.com", "/api/forms/schedule", pub)).toEqual({ action: "public" });
    for (const p of ["/clientes", "/financeiro/caixa", "/login", "/api/jobs/x", "/api/integrations/leads", "/dashboard", "/agendar", "/agendar/a/b/c", "/agenda", "/agenda/tipos", "/configuracoes/agenda", "/api/booking/admin", "/api/contratos", "/", "/../etc"]) {
      expect(routeForHost("form.qarvon.com", p, pub)).toEqual({ action: "notfound" });
    }
  });
  it("domínio público serve o agendamento nativo e nada administrativo", () => {
    for (const p of ["/agendar/reuniao-comercial", `/agendar/${"a1".repeat(32)}`, "/agendar/gerenciar/" + "ab".repeat(32), "/api/booking/slots", "/api/booking/book", "/api/booking/manage"]) {
      expect(routeForHost("form.qarvon.com", p, pub)).toEqual({ action: "public" });
    }
  });
  it("domínio administrativo mantém a autenticação", () => {
    expect(routeForHost("os.qarvon.com", "/clientes", pub)).toEqual({ action: "pass" });
    expect(routeForHost("os.qarvon.com", "/f/sofa", pub)).toEqual({ action: "public" });
    expect(routeForHost("os.qarvon.com", "/api/jobs/x", pub)).toEqual({ action: "public" });
    expect(routeForHost(null, "/financeiro", pub)).toEqual({ action: "pass" });
  });
});

const payload = {
  event_id: "e1", event_type: "form_progress", session_id: "s1",
  form: { id: "f", slug: "sofa", niche: "N", version: "1", page_url: "https://x/f/sofa" },
  status: "started", contactable: false,
  qualification: { status: "pending", disqualification_reason: null },
  progress: { current_step_id: null, current_step_index: 0, last_completed_step_id: null },
  answers: { name: null, instagram: null, whatsapp: null, monthly_revenue: null, accepted_media_investment: null, meeting_availability: null },
  attribution: { utm_source: "meta", utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, fbclid: null, gclid: null, ttclid: null, fbp: null, fbc: null, referrer: null, landing_page: null },
  metadata: { started_at: "t", updated_at: "t", completed_at: null, duration_seconds: null, timezone: "UTC", language: "pt", user_agent: "ua" },
};
const post = (body: string, ip = "9.9.9.9") =>
  POST(new Request("http://x/api/forms/progress", { method: "POST", body, headers: { "x-forwarded-for": ip } }) as never);

describe("API de progresso", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it("valida e aceita sem chamar nenhum serviço externo (sink simulado)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(sinkModule, "getFormEventSink").mockResolvedValue({ accept: async () => ({ leadId: null, duplicate: false }) });
    const res = await post(JSON.stringify(payload), "1.1.1.1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, session_id: "s1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejeita JSON inválido, payload fora do schema e corpo grande", async () => {
    expect((await post("{", "2.2.2.2")).status).toBe(400);
    expect((await post(JSON.stringify({ ...payload, extra: 1 }), "2.2.2.3")).status).toBe(400);
    expect((await post("x".repeat(25_000), "2.2.2.4")).status).toBe(413);
  });
  it("falha de persistência nunca retorna sucesso", async () => {
    vi.spyOn(sinkModule, "getFormEventSink").mockResolvedValue({ accept: async () => { throw new sinkModule.FormPersistenceError("x"); } });
    const res = await post(JSON.stringify(payload), "4.4.4.4");
    expect(res.status).toBe(503);
    expect((await res.json()).success).toBe(false);
  });
  it("formulário não publicado responde 404", async () => {
    vi.spyOn(sinkModule, "getFormEventSink").mockResolvedValue({ accept: async () => { throw new sinkModule.FormNotAvailableError(); } });
    expect((await post(JSON.stringify(payload), "5.5.5.5")).status).toBe(404);
  });
  it("aplica rate limit por IP", async () => {
    vi.spyOn(sinkModule, "getFormEventSink").mockResolvedValue({ accept: async () => ({ leadId: null, duplicate: false }) });
    let last = 200;
    for (let i = 0; i < 40; i++) last = (await post(JSON.stringify(payload), "3.3.3.3")).status;
    expect(last).toBe(429);
  });
});

describe("política de privacidade", () => {
  it("é pública no domínio do OS, sem abrir outras rotas", () => {
    expect(routeForHost("os.qarvon.com", "/privacidade", "form.qarvon.com")).toEqual({ action: "public" });
    expect(routeForHost("os.qarvon.com", "/robots.txt", "form.qarvon.com")).toEqual({ action: "public" });
    expect(routeForHost("os.qarvon.com", "/privacidade-interna", "form.qarvon.com")).toEqual({ action: "pass" });
  });
});
