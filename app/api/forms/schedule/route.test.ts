import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, issue } = vi.hoisted(() => ({ rpc: vi.fn(), issue: vi.fn(async (leadId: string, base: string) => `${base}/agendar/tok-${leadId}`) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/scheduling/public-booking", () => ({ issuePublicBookingLinkSystem: issue }));
vi.mock("@/lib/public-forms/rateLimit", () => ({ checkRateLimit: () => true }));

import { POST } from "./route";
const req = (body: unknown) => new Request("http://x/api/forms/schedule", { method: "POST", body: JSON.stringify(body) }) as never;

describe("POST /api/forms/schedule", () => {
  beforeEach(() => { rpc.mockReset(); issue.mockClear(); process.env.APP_BASE_URL = "https://os.example.test"; });
  it("emite o link só do lead da própria sessão qualificada em modo nativo", async () => {
    rpc.mockResolvedValue({ data: { lead_id: "L1", qualified: true, mode: "native" }, error: null });
    const res = await POST(req({ slug: "sofa", session_id: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f" }));
    expect(await res.json()).toEqual({ url: "https://os.example.test/agendar/tok-L1" });
    expect(issue).toHaveBeenCalledWith("L1", "https://os.example.test");
  });
  it.each([
    [{ lead_id: "L1", qualified: false, mode: "native" }],
    [{ lead_id: "L1", qualified: true, mode: "external" }],
    [{ lead_id: null, qualified: true, mode: "native" }],
    [null],
  ])("recusa sem sessão elegível (%j)", async (target) => {
    rpc.mockResolvedValue({ data: target, error: null });
    const res = await POST(req({ slug: "sofa", session_id: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f" }));
    expect(res.status).toBe(404);
    expect(issue).not.toHaveBeenCalled();
  });
  it("rejeita payload inválido e campos extras", async () => {
    expect((await POST(req({ slug: "../x", session_id: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f" }))).status).toBe(400);
    expect((await POST(req({ slug: "sofa", session_id: "curto" }))).status).toBe(400);
    expect((await POST(req({ slug: "sofa", session_id: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f", lead_id: "L2" }))).status).toBe(400);
  });
});
