// @vitest-environment node
//
// Testa a orquestração da rota (auth por segredo, agregação do resultado) —
// mesmo padrão de app/api/jobs/meta-marketing-sync/route.test.ts.
// generateFinancialRecordsForAllOrganizations já isola falhas por
// organização internamente (lib/finance/mutations.ts), então é mockada
// aqui como uma unidade só.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateFinancialRecordsForAllOrganizations } = vi.hoisted(() => ({
  generateFinancialRecordsForAllOrganizations: vi.fn(),
}));
vi.mock("@/lib/finance/mutations", () => ({ generateFinancialRecordsForAllOrganizations }));

vi.mock("@/lib/jobs/run", () => ({
  correlationIdFrom: () => "correlacao",
  runJob: async (_name: string, correlationId: string, work: () => Promise<{ value: unknown }>) => ({
    alreadyRunning: false,
    correlationId,
    value: (await work()).value,
  }),
}));

const { POST } = await import("@/app/api/jobs/financial-generation/route");

const SECRET = "test-financial-secret";

function request(auth?: string | null) {
  const headers: Record<string, string> = {};
  if (auth !== null) headers.authorization = auth ?? `Bearer ${SECRET}`;
  return new Request("http://localhost/api/jobs/financial-generation", { method: "POST", headers });
}

beforeEach(() => {
  vi.stubEnv("FINANCIAL_JOBS_SECRET", SECRET);
  generateFinancialRecordsForAllOrganizations.mockReset();
  generateFinancialRecordsForAllOrganizations.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/jobs/financial-generation", () => {
  it("rejeita como INTERNAL_ERROR quando FINANCIAL_JOBS_SECRET não está configurado", async () => {
    vi.unstubAllEnvs();
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ success: false, error: "INTERNAL_ERROR" });
  });

  it("rejeita como UNAUTHORIZED sem header Authorization", async () => {
    const response = await POST(request(null));
    expect(response.status).toBe(401);
  });

  it("rejeita como UNAUTHORIZED com segredo incorreto", async () => {
    const response = await POST(request("Bearer segredo-errado"));
    expect(response.status).toBe(401);
  });

  it("devolve o resultado agregado por organização", async () => {
    generateFinancialRecordsForAllOrganizations.mockResolvedValue([
      { organizationId: "org-1", receivablesCreated: 2, payablesCreated: 1, error: null },
      { organizationId: "org-2", receivablesCreated: 0, payablesCreated: 0, error: "Falha ao consultar contratos ativos." },
    ]);

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      checked: 2,
      results: [
        { organizationId: "org-1", receivablesCreated: 2, payablesCreated: 1, error: null },
        { organizationId: "org-2", receivablesCreated: 0, payablesCreated: 0, error: "Falha ao consultar contratos ativos." },
      ],
    });
  });

  it("rejeita como INTERNAL_ERROR quando a consulta de organizações falha", async () => {
    generateFinancialRecordsForAllOrganizations.mockRejectedValue(new Error("Falha ao consultar organizações para geração financeira."));
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ success: false, error: "INTERNAL_ERROR" });
  });
});
