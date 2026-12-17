import { describe, expect, it, vi } from "vitest";
import { listStaticForms } from "@/lib/public-forms/forms";
import { parseFormConfig } from "@/lib/public-forms/config-schema";
import { evaluateAnswers, eventContentHash } from "@/lib/public-forms/evaluate";
import { createSupabaseSink, FormNotAvailableError, FormPersistenceError, type FormEventPayload } from "@/lib/public-forms/sink";
import { importStaticForms } from "@/lib/public-forms/import";
import { clearSlugCache, isPublishedSlug } from "@/lib/public-forms/repository";

vi.mock("server-only", () => ({}));

const forms = listStaticForms();
const sofa = forms.find((f) => f.slug === "sofa")!;

function payloadFor(config = sofa, over: Record<string, unknown> = {}, status = "pending"): FormEventPayload {
  const choice = (id: string, bad = false) => {
    const q = config.questions.find((x) => x.id === id);
    if (!q || q.type !== "choice") return null;
    return (q.options.find((o) => !!o.disqualifies === bad) ?? q.options[0]).value;
  };
  return {
    event_id: "e", event_type: "form_progress", session_id: "s1",
    form: { id: config.id, slug: config.slug, niche: config.niche, version: config.version, page_url: "https://f/x" },
    status: "in_progress", contactable: true,
    qualification: { status, disqualification_reason: null },
    progress: { current_step_id: null, current_step_index: 0, last_completed_step_id: null },
    answers: {
      name: "Maria Teste",
      instagram: { raw: "@maria.teste", username: "maria.teste", url: "https://instagram.com/maria.teste" },
      whatsapp: { country: "BR", country_code: "55", national_number: "11987654321", e164: "+5511987654321", display: "x" },
      monthly_revenue: choice("monthly_revenue"), accepted_media_investment: choice("accepted_media_investment"), meeting_availability: choice("meeting_availability"),
      ...over,
    },
    attribution: { utm_source: "meta", utm_medium: null, utm_campaign: "c", utm_content: "ad1", utm_term: null, fbclid: null, gclid: null, ttclid: null, fbp: null, fbc: null, referrer: null, landing_page: null },
    metadata: { started_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:05:00Z", completed_at: null, duration_seconds: null, timezone: "UTC", language: "pt", user_agent: "ua" },
  } as FormEventPayload;
}

describe("configuração versionada", () => {
  it("os 3 formulários passam no schema e voltam idênticos ao motor", () => {
    expect(forms.map((f) => f.slug).sort()).toEqual(["geral", "porcelanato", "sofa"]);
    for (const f of forms) {
      const roundTrip = parseFormConfig(JSON.parse(JSON.stringify(f)));
      expect(roundTrip).toEqual(f);
    }
  });
  it("rejeita configuração malformada", () => {
    expect(parseFormConfig({ ...sofa, questions: [] })).toBeNull();
    expect(parseFormConfig(null)).toBeNull();
  });
});

describe("qualificação no servidor", () => {
  it("fluxo completo qualifica", () => {
    expect(evaluateAnswers(sofa, payloadFor()).status).toBe("qualified");
  });
  it("opção desqualificante desqualifica com o motivo da configuração", () => {
    const ev = evaluateAnswers(sofa, payloadFor(sofa, { monthly_revenue: sofa.questions.flatMap((q) => (q.type === "choice" ? q.options : [])).find((o) => o.disqualifies)!.value }));
    expect(ev.status).toBe("disqualified");
    expect(ev.reason).toBe("revenue_below_30000");
  });
  it("não confia no status declarado pelo navegador", () => {
    const fake = payloadFor(sofa, { monthly_revenue: null, accepted_media_investment: null, meeting_availability: null }, "qualified");
    expect(evaluateAnswers(sofa, fake).status).toBe("pending");
  });
  it("telefone adulterado não vira contato", () => {
    const p = payloadFor(sofa, { whatsapp: { country: "BR", country_code: "55", national_number: "11987654321", e164: "+5599000000000", display: "x" } });
    expect(evaluateAnswers(sofa, p).whatsappE164).toBeNull();
  });
  it("hash igual para reenvio idêntico e diferente para resposta corrigida", () => {
    const a = evaluateAnswers(sofa, payloadFor());
    const b = evaluateAnswers(sofa, payloadFor(sofa, { name: "Maria Corrigida" }));
    expect(eventContentHash(a, "form_progress")).toBe(eventContentHash(evaluateAnswers(sofa, payloadFor()), "form_progress"));
    expect(eventContentHash(a, "form_progress")).not.toBe(eventContentHash(b, "form_progress"));
  });
});

const resolvedRow = { form_id: "f", version_id: "v1", label: sofa.version, config: sofa };

describe("sink nativo", () => {
  it("envia ao banco o status recalculado e a versão fixada da sessão", async () => {
    const rpc = vi.fn(async (fn: string, ...rest: unknown[]) => (void rest,  fn === "resolve_form_version" ? { data: resolvedRow, error: null } : { data: { lead_id: "L1", duplicate: false }, error: null }));
    const r = await createSupabaseSink({ rpc }, () => Date.parse("2026-01-01T01:00:00Z")).accept(payloadFor(sofa, {}, "pending"));
    expect(r).toMatchObject({ leadId: "L1", duplicate: false });
    const call = rpc.mock.calls.find((c) => c[0] === "ingest_form_event")!;
    expect(call[1]).toMatchObject({ p_version_id: "v1", p_session_key: "s1" });
    const ev = (call[1] as { p_event: Record<string, unknown> }).p_event;
    expect(ev).toMatchObject({ qualification_status: "qualified", client_qualification_status: "pending", status_mismatch: true });
    expect(JSON.stringify(call[1])).not.toContain("organization");
  });
  it("data do cliente no futuro é limitada ao relógio do servidor", async () => {
    const rpc = vi.fn(async (fn: string, ...rest: unknown[]) => (void rest,  fn === "resolve_form_version" ? { data: resolvedRow, error: null } : { data: { lead_id: null, duplicate: false }, error: null }));
    const p = payloadFor(); p.metadata.updated_at = "2099-01-01T00:00:00Z";
    await createSupabaseSink({ rpc }, () => Date.parse("2026-01-01T01:00:00Z")).accept(p);
    const ev = (rpc.mock.calls.find((c) => c[0] === "ingest_form_event")![1] as { p_event: { client_updated_at: string } }).p_event;
    expect(ev.client_updated_at).toBe("2026-01-01T01:00:00.000Z");
  });
  it("formulário não publicado", async () => {
    await expect(createSupabaseSink({ rpc: async () => ({ data: null, error: null }) }).accept(payloadFor())).rejects.toBeInstanceOf(FormNotAvailableError);
  });
  it("falha do banco não é engolida", async () => {
    const rpc = vi.fn(async (fn: string, ...rest: unknown[]) => (void rest,  fn === "resolve_form_version" ? { data: resolvedRow, error: null } : { data: null, error: { message: "boom" } }));
    await expect(createSupabaseSink({ rpc }).accept(payloadFor())).rejects.toBeInstanceOf(FormPersistenceError);
    expect(rpc.mock.calls.some((c) => c[0] === "record_form_ingest_failure")).toBe(true);
    expect(JSON.stringify(rpc.mock.calls.filter((c) => c[0] === "record_form_ingest_failure"))).not.toContain("Maria");
  });
  it("falha na consulta de versão também é erro de persistência", async () => {
    await expect(createSupabaseSink({ rpc: async () => ({ data: null, error: { message: "x" } }) }).accept(payloadFor())).rejects.toBeInstanceOf(FormPersistenceError);
  });
});

describe("importação e slugs", () => {
  it("importa as 3 configurações exatamente como estão, organização vinda do chamador", async () => {
    const rpc = vi.fn(async () => ({ data: { result: "IMPORTED" }, error: null }));
    const out = await importStaticForms({ rpc }, "org-1");
    expect(out).toHaveLength(3);
    for (const c of rpc.mock.calls as unknown as Array<[string, { p_organization_id: string; p_config: unknown }]>) {
      expect(c[1].p_organization_id).toBe("org-1");
      expect(forms).toContainEqual(c[1].p_config);
    }
  });
  it("resolve slug por consulta e usa cache curto", async () => {
    clearSlugCache();
    const rpc = vi.fn(async () => ({ data: resolvedRow, error: null }));
    expect(await isPublishedSlug("sofa", { rpc }, 1000)).toBe(true);
    expect(await isPublishedSlug("sofa", { rpc }, 2000)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    const none = vi.fn(async () => ({ data: null, error: null }));
    expect(await isPublishedSlug("x-nao", { rpc: none }, 1000)).toBe(false);
    clearSlugCache();
    expect(await isPublishedSlug("falha", { rpc: async () => ({ data: null, error: { message: "e" } }) }, 1000)).toBe(false);
  });
});
