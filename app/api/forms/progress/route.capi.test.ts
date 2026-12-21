// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ dispatch: vi.fn(), accept: vi.fn() }));
vi.mock("@/lib/public-forms/meta-capi", () => ({ dispatchFormMetaEvent: h.dispatch }));
vi.mock("@/lib/scheduling/booking-http", () => ({ rateLimited: async () => false }));
vi.mock("@/lib/public-forms/sink", () => ({
  getFormEventSink: async () => ({ accept: h.accept }),
  FormNotAvailableError: class extends Error {},
}));
const { POST } = await import("@/app/api/forms/progress/route");

const body = JSON.stringify({
  event_id: "e1", event_type: "form_progress", session_id: "s1",
  form: { id: "f", slug: "sofa", niche: "N", version: "1", page_url: "https://x/f/sofa" },
  status: "started", contactable: false,
  qualification: { status: "pending", disqualification_reason: null },
  progress: { current_step_id: null, current_step_index: 0, last_completed_step_id: null },
  answers: { name: null, instagram: null, whatsapp: null, monthly_revenue: null, accepted_media_investment: null, meeting_availability: null },
  attribution: { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, fbclid: null, gclid: null, ttclid: null, fbp: "fb.1", fbc: "fc.1", referrer: null, landing_page: null },
  metadata: { started_at: "t", updated_at: "t", completed_at: null, duration_seconds: null, timezone: "UTC", language: "pt", user_agent: "ua" },
});
const post = () => POST(new Request("http://x/api/forms/progress", { method: "POST", body }) as never);

beforeEach(() => { h.dispatch.mockReset().mockResolvedValue("sent"); h.accept.mockReset(); });

describe("POST /api/forms/progress × CAPI", () => {
  it("sem lead não dispara nenhum evento", async () => {
    h.accept.mockResolvedValue({ leadId: null, qualification: "pending" });
    expect((await post()).status).toBe(200);
    expect(h.dispatch).not.toHaveBeenCalled();
  });
  it("lead não qualificado: só Lead (IDENTIFIED), nunca QualifiedLead", async () => {
    h.accept.mockResolvedValue({ leadId: "L1", qualification: "disqualified" });
    await post();
    expect(h.dispatch.mock.calls.map((c) => c[0].milestone)).toEqual(["IDENTIFIED"]);
  });
  it("lead qualificado: Lead e QualifiedLead", async () => {
    h.accept.mockResolvedValue({ leadId: "L1", qualification: "qualified" });
    await post();
    expect(h.dispatch.mock.calls.map((c) => c[0].milestone)).toEqual(["IDENTIFIED", "QUALIFIED"]);
  });
  it("falha/exceção do CAPI não impede a resposta de sucesso nem o lead", async () => {
    h.accept.mockResolvedValue({ leadId: "L1", qualification: "qualified" });
    h.dispatch.mockRejectedValue(new Error("Meta fora do ar"));
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, lead_id: "L1" });
  });
});
