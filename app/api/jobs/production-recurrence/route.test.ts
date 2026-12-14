// @vitest-environment node
//
// Mesmo padrão de app/api/jobs/financial-generation/route.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateRecurringProductionTasksForAllOrganizations } = vi.hoisted(() => ({
  generateRecurringProductionTasksForAllOrganizations: vi.fn(),
}));
vi.mock("@/lib/production/recurrence", () => ({ generateRecurringProductionTasksForAllOrganizations }));

vi.mock("@/lib/jobs/run", () => ({
  correlationIdFrom: () => "correlacao",
  runJob: async (_name: string, correlationId: string, work: () => Promise<{ value: unknown }>) => ({
    alreadyRunning: false,
    correlationId,
    value: (await work()).value,
  }),
}));

const { POST } = await import("@/app/api/jobs/production-recurrence/route");

const SECRET = "test-production-secret";

function request(auth?: string | null) {
  const headers: Record<string, string> = {};
  if (auth !== null) headers.authorization = auth ?? `Bearer ${SECRET}`;
  return new Request("http://localhost/api/jobs/production-recurrence", { method: "POST", headers });
}

beforeEach(() => {
  vi.stubEnv("PRODUCTION_JOBS_SECRET", SECRET);
  generateRecurringProductionTasksForAllOrganizations.mockReset();
  generateRecurringProductionTasksForAllOrganizations.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/jobs/production-recurrence", () => {
  it("rejeita como INTERNAL_ERROR quando PRODUCTION_JOBS_SECRET não está configurado", async () => {
    vi.unstubAllEnvs();
    const response = await POST(request());
    expect(response.status).toBe(500);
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
    generateRecurringProductionTasksForAllOrganizations.mockResolvedValue([
      { organizationId: "org-1", created: 2, error: null },
      { organizationId: "org-2", created: 0, error: "Falha ao consultar tarefas recorrentes." },
    ]);
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      checked: 2,
      results: [
        { organizationId: "org-1", created: 2, error: null },
        { organizationId: "org-2", created: 0, error: "Falha ao consultar tarefas recorrentes." },
      ],
    });
  });
});
