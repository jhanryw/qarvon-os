import { beforeEach, describe, expect, it, vi } from "vitest";

const { issue } = vi.hoisted(() => ({ issue: vi.fn() }));
vi.mock("@/lib/scheduling/booking-service", () => ({ issueSessionLink: issue }));
vi.mock("@/lib/public-forms/rateLimit", () => ({ checkRateLimit: () => true }));

import { POST } from "./route";
const SID = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const req = (body: unknown) => new Request("http://x/api/forms/schedule", { method: "POST", body: JSON.stringify(body) }) as never;

describe("POST /api/forms/schedule", () => {
  beforeEach(() => issue.mockReset());
  it("devolve a URL relativa com token opaco, sem dados pessoais", async () => {
    issue.mockResolvedValue({ url: `/agendar/reuniao-comercial?s=${"a".repeat(64)}` });
    const res = await POST(req({ slug: "porcelanato", session_id: SID }));
    const body = (await res.json()) as { url: string };
    expect(body.url).toMatch(/^\/agendar\/reuniao-comercial\?s=[0-9a-f]{64}$/);
    expect(body.url).not.toContain(SID);
    expect(issue).toHaveBeenCalledWith("porcelanato", SID);
  });
  it.each([["not_qualified"], ["not_native"], ["booking_type_unavailable"], ["not_found"]])("recusa quando a sessão não é elegível (%s)", async (reason) => {
    issue.mockResolvedValue({ error: reason });
    expect((await POST(req({ slug: "porcelanato", session_id: SID }))).status).toBe(404);
  });
  it("rejeita payload inválido e campos extras", async () => {
    expect((await POST(req({ slug: "../x", session_id: SID }))).status).toBe(400);
    expect((await POST(req({ slug: "sofa", session_id: "curto" }))).status).toBe(400);
    expect((await POST(req({ slug: "sofa", session_id: SID, lead_id: "L2" }))).status).toBe(400);
  });
});
