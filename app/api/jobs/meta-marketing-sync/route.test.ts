// @vitest-environment node
//
// Testa a orquestração da rota (auth por segredo, resolução do intervalo,
// isolamento de falhas por conta) — a lógica de sincronização em si já tem
// testes próprios (lib/meta-marketing/sync.test.ts). listAllAdAccountsDueForSync
// e runIncrementalSync são mockados.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { listAllAdAccountsDueForSync, enqueueSync, enqueueRequestedSyncs, processOpenSyncRuns } = vi.hoisted(() => ({
  listAllAdAccountsDueForSync: vi.fn(),
  enqueueSync: vi.fn(),
  enqueueRequestedSyncs: vi.fn(),
  processOpenSyncRuns: vi.fn(),
}));
vi.mock("@/lib/meta-marketing/sync", () => ({ listAllAdAccountsDueForSync, enqueueSync, enqueueRequestedSyncs, processOpenSyncRuns, runBudgetSeconds: () => 240 }));

vi.mock("@/lib/jobs/run", () => ({
  correlationIdFrom: () => "correlacao",
  runJob: async (_name: string, correlationId: string, work: () => Promise<{ value: unknown }>) => ({
    alreadyRunning: false,
    correlationId,
    value: (await work()).value,
  }),
}));
vi.mock("@/lib/meta-marketing/alert-evaluation", () => ({ evaluateAlertsForAllOrganizations: async () => [] }));

vi.mock("@/lib/notifications/job", () => ({ runNotificationsForAllOrganizations: vi.fn(async () => []) }));
vi.mock("@/lib/ad-budget/job", () => ({ runBudgetForAllOrganizations: vi.fn(async () => []) }));
vi.mock("@/lib/performance/job", () => ({ runPerformanceForAllOrganizations: async () => [] }));

const { POST } = await import("@/app/api/jobs/meta-marketing-sync/route");

const SECRET = "test-sync-secret";

function request(auth?: string | null) {
  const headers: Record<string, string> = {};
  if (auth !== null) headers.authorization = auth ?? `Bearer ${SECRET}`;
  return new Request("http://localhost/api/jobs/meta-marketing-sync", { method: "POST", headers });
}

beforeEach(() => {
  vi.stubEnv("META_MARKETING_SYNC_SECRET", SECRET);
  listAllAdAccountsDueForSync.mockReset();
  enqueueSync.mockReset();
  enqueueRequestedSyncs.mockReset();
  processOpenSyncRuns.mockReset();
  processOpenSyncRuns.mockResolvedValue([]);
  listAllAdAccountsDueForSync.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/jobs/meta-marketing-sync", () => {
  it("rejeita como INTERNAL_ERROR quando META_MARKETING_SYNC_SECRET não está configurado", async () => {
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

  it("usa o intervalo padrão de 60 minutos quando nenhum está configurado", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, intervalMinutes: 60, checked: 0 });
    expect(listAllAdAccountsDueForSync).toHaveBeenCalledWith(60);
  });

  it("usa o intervalo configurado via META_MARKETING_SYNC_INTERVAL_MINUTES", async () => {
    vi.stubEnv("META_MARKETING_SYNC_INTERVAL_MINUTES", "30");
    await POST(request());
    expect(listAllAdAccountsDueForSync).toHaveBeenCalledWith(30);
  });

  it("recorre ao padrão quando o intervalo configurado é inválido (não numérico ou <= 0)", async () => {
    vi.stubEnv("META_MARKETING_SYNC_INTERVAL_MINUTES", "-5");
    await POST(request());
    expect(listAllAdAccountsDueForSync).toHaveBeenCalledWith(60);
  });

  const due = [
    { adAccount: { id: "acc-1", organization_id: "org-1" }, organizationTimezone: "America/Sao_Paulo" },
    { adAccount: { id: "acc-2", organization_id: "org-2", sync_requested_at: "2026-12-21T10:00:00Z" }, organizationTimezone: "America/Sao_Paulo" },
  ];
  const finished = (id: string, org: string, extra: object = {}) => ({ ad_account_id: id, organization_id: org, status: "SUCCESS", error: null, last_error: null, ...extra });

  it("enfileira cada conta pendente, executa dentro do orçamento e devolve o resultado", async () => {
    listAllAdAccountsDueForSync.mockResolvedValue(due);
    processOpenSyncRuns.mockResolvedValue([finished("acc-1", "org-1"), finished("acc-2", "org-2", { status: "RUNNING", last_error: "Aguardando nova tentativa." })]);

    const body = await (await POST(request())).json();

    expect(body.checked).toBe(2);
    expect(body.results).toEqual([
      { adAccountId: "acc-1", organizationId: "org-1", status: "SUCCESS", error: null },
      { adAccountId: "acc-2", organizationId: "org-2", status: "RUNNING", error: "Aguardando nova tentativa." },
    ]);
    expect(enqueueSync).toHaveBeenNthCalledWith(1, "acc-1", "INCREMENTAL", { organizationId: "org-1", organizationTimezone: "America/Sao_Paulo" }, { retryNow: false });
    expect(enqueueSync).toHaveBeenNthCalledWith(2, "acc-2", "INCREMENTAL", expect.anything(), { retryNow: true });
    expect(processOpenSyncRuns.mock.calls[0][0].deadline).toBeGreaterThan(Date.now());
  });

  it("isola a falha de uma conta sem interromper as demais", async () => {
    listAllAdAccountsDueForSync.mockResolvedValue(due);
    enqueueSync.mockRejectedValueOnce(new Error("Conta sem acesso."));
    processOpenSyncRuns.mockResolvedValue([finished("acc-2", "org-2")]);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect((await response.json()).results).toEqual([
      { adAccountId: "acc-1", organizationId: "org-1", status: "FAILED", error: "Conta sem acesso." },
      { adAccountId: "acc-2", organizationId: "org-2", status: "SUCCESS", error: null },
    ]);
  });
});
