// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getClientById, listScriptItemsByIds, renderScriptsPdf } = vi.hoisted(() => ({
  getClientById: vi.fn(),
  listScriptItemsByIds: vi.fn(),
  renderScriptsPdf: vi.fn(),
}));
vi.mock("@/lib/clients/queries", () => ({ getClientById }));
vi.mock("@/lib/production/scripts-queries", () => ({ listScriptItemsByIds }));
vi.mock("@/lib/production/scripts-pdf", () => ({ renderScriptsPdf }));

const { POST } = await import("@/app/api/producao/[clientId]/roteiros/pdf/route");

const CLIENT = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";
const req = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body) });
const ctx = (clientId = CLIENT) => ({ params: Promise.resolve({ clientId }) });

beforeEach(() => {
  vi.clearAllMocks();
  getClientById.mockResolvedValue({ trade_name: "Cliente Ç" });
  renderScriptsPdf.mockResolvedValue(Buffer.from("%PDF-1.4"));
});

describe("POST roteiros/pdf", () => {
  it("exporta somente os ids selecionados, do cliente da rota", async () => {
    listScriptItemsByIds.mockResolvedValue([{ id: ID, title: "T", description: null, script: "x" }]);
    const res = await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx());
    expect(res.status).toBe(200);
    expect(listScriptItemsByIds).toHaveBeenCalledWith(CLIENT, [ID]);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("roteiros-cliente-c-2026-12-01-2026-12-31.pdf");
  });

  it("ids de outro cliente/organização (nenhum retornado) => 404, sem PDF", async () => {
    listScriptItemsByIds.mockResolvedValue([]);
    const res = await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx());
    expect(res.status).toBe(404);
    expect(renderScriptsPdf).not.toHaveBeenCalled();
  });

  it("valida entrada", async () => {
    expect((await POST(req({ ids: [], from: "2026-12-01", to: "2026-12-31" }), ctx())).status).toBe(400);
    expect((await POST(req({ ids: [ID], from: "x", to: "2026-12-31" }), ctx())).status).toBe(400);
    expect((await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx("nao-uuid"))).status).toBe(400);
  });
});

describe("POST roteiros/pdf — segurança e limites", () => {
  it("sem sessão => 401; sem acesso => 403; nada é renderizado", async () => {
    const { AppError } = await import("@/lib/errors");
    getClientById.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "x"));
    expect((await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx())).status).toBe(401);
    getClientById.mockRejectedValueOnce(new AppError("NO_ACCESS", "x"));
    expect((await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx())).status).toBe(403);
    expect(renderScriptsPdf).not.toHaveBeenCalled();
  });

  it("limita a quantidade de ids e o volume de texto", async () => {
    const many = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect((await POST(req({ ids: many, from: "2026-12-01", to: "2026-12-31" }), ctx())).status).toBe(400);
    listScriptItemsByIds.mockResolvedValue([{ title: "t", description: null, script: "x".repeat(500_000) }]);
    const res = await POST(req({ ids: [ID], from: "2026-12-01", to: "2026-12-31" }), ctx());
    expect(res.status).toBe(413);
    expect(renderScriptsPdf).not.toHaveBeenCalled();
  });
});
