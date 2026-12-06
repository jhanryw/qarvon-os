import { describe, expect, it, vi, beforeEach } from "vitest";
import { AppError } from "@/lib/errors";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const {
  createClient: createClientRecord,
  updateClient,
  createClientService,
  getClientDeletionBlockers,
  deleteClient,
} = await import("@/lib/clients/mutations");

type FakeResponse = { data: unknown; error: unknown };

// Mesmo padrão de fakeSupabase em lib/leads/mutations.test.ts: fake
// específico para os métodos usados em lib/clients/mutations.ts, não um
// mock genérico de Postgres.
function fakeSupabase(responses: FakeResponse[]) {
  let cursor = 0;
  const calls: { insert: unknown[]; update: unknown[] } = {
    insert: [],
    update: [],
  };
  const next = () => {
    const response = responses[cursor];
    cursor += 1;
    return Promise.resolve(response ?? { data: null, error: null });
  };
  const chain = {
    select: () => chain,
    eq: () => chain,
    insert: (payload: unknown) => {
      calls.insert.push(payload);
      return chain;
    },
    update: (payload: unknown) => {
      calls.update.push(payload);
      return chain;
    },
    maybeSingle: next,
    single: next,
  };
  return { client: { from: () => chain }, calls };
}

const TENANT = { organizationId: "org-1" };
const CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const SERVICE_TYPE_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
  getTenantContext.mockResolvedValue(TENANT);
});

describe("createClient", () => {
  it("cria um cliente válido com só trade_name, com status ACTIVE por padrão", async () => {
    const fake = fakeSupabase([
      { data: { id: CLIENT_ID, trade_name: "Cliente Teste" }, error: null },
    ]);
    createClient.mockResolvedValue(fake.client);

    const result = await createClientRecord({ tradeName: "Cliente Teste" });

    expect(result).toEqual({ id: CLIENT_ID, trade_name: "Cliente Teste" });
    expect(fake.calls.insert[0]).toMatchObject({
      organization_id: "org-1",
      trade_name: "Cliente Teste",
      status: "ACTIVE",
    });
  });

  it("nunca aceita organization_id vindo do input (schema .strict())", async () => {
    const fake = fakeSupabase([{ data: { id: CLIENT_ID }, error: null }]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      createClientRecord({
        tradeName: "Cliente Teste",
        organizationId: "outra-org",
      } as never),
    ).rejects.toThrow();
  });

  it("distingue sessão ausente (UNAUTHENTICATED) de sessão sem acesso (NO_ACCESS)", async () => {
    getTenantContext.mockRejectedValueOnce(
      new AppError("UNAUTHENTICATED", "Sessão não autenticada."),
    );
    await expect(createClientRecord({ tradeName: "X" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
});

describe("updateClient", () => {
  it("rejeita cliente de outra organização como NOT_FOUND", async () => {
    const fake = fakeSupabase([{ data: null, error: null }]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      updateClient(CLIENT_ID, { tradeName: "Novo nome" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("atualiza só os campos presentes no input", async () => {
    const fake = fakeSupabase([
      { data: { id: CLIENT_ID }, error: null },
      { data: { id: CLIENT_ID, status: "PAUSED" }, error: null },
    ]);
    createClient.mockResolvedValue(fake.client);

    await updateClient(CLIENT_ID, { status: "PAUSED" });

    expect(fake.calls.update[0]).toEqual({ status: "PAUSED" });
  });
});

describe("createClientService", () => {
  it("rejeita cliente de outra organização como NOT_FOUND", async () => {
    const fake = fakeSupabase([{ data: null, error: null }]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      createClientService(CLIENT_ID, {
        serviceTypeId: SERVICE_TYPE_ID,
        billingType: "ONE_TIME",
        amount: 500,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejeita tipo de serviço inativo", async () => {
    const fake = fakeSupabase([
      { data: { id: CLIENT_ID }, error: null },
      { data: { id: SERVICE_TYPE_ID, active: false }, error: null },
    ]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      createClientService(CLIENT_ID, {
        serviceTypeId: SERVICE_TYPE_ID,
        billingType: "ONE_TIME",
        amount: 500,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("cria o serviço quando cliente e tipo de serviço são válidos", async () => {
    const fake = fakeSupabase([
      { data: { id: CLIENT_ID }, error: null },
      { data: { id: SERVICE_TYPE_ID, active: true }, error: null },
      { data: { id: "service-1" }, error: null },
    ]);
    createClient.mockResolvedValue(fake.client);

    const result = await createClientService(CLIENT_ID, {
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "RECURRING",
      amount: 1500,
      recurrence: "Mensal",
      dueDay: 10,
    });

    expect(result).toEqual({ id: "service-1" });
    expect(fake.calls.insert[0]).toMatchObject({
      organization_id: "org-1",
      client_id: CLIENT_ID,
      service_type_id: SERVICE_TYPE_ID,
      billing_type: "RECURRING",
      amount: 1500,
    });
  });
});

// RPC get_client_deletion_blockers (migration 20261209140000) — a
// contagem/recálculo real já foi validada em Postgres local
// descartável; aqui cobre-se só a chamada e o filtro de blocking_count
// > 0 (a UI só deve mostrar motivos que de fato bloqueiam).
describe("getClientDeletionBlockers", () => {
  it("chama a RPC e devolve só os motivos com blocking_count > 0", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        { reason: "contracts", blocking_count: 2 },
        { reason: "receivables", blocking_count: 0 },
        { reason: "payables", blocking_count: 0 },
      ],
      error: null,
    });
    createClient.mockResolvedValue({ rpc });

    const result = await getClientDeletionBlockers(CLIENT_ID);

    expect(rpc).toHaveBeenCalledWith("get_client_deletion_blockers", { p_client_id: CLIENT_ID });
    expect(result).toEqual([{ reason: "contracts", blockingCount: 2 }]);
  });
});

describe("deleteClient", () => {
  it("exclui o cliente isolado pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: null });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteClient(CLIENT_ID);

    expect(from).toHaveBeenCalledWith("clients");
    expect(eqId).toHaveBeenCalledWith("id", CLIENT_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });

  it("mapeia violação de FK (23503) para HAS_DEPENDENCIES", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: { code: "23503", message: "fk violation" } });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await expect(deleteClient(CLIENT_ID)).rejects.toMatchObject({ code: "HAS_DEPENDENCIES" });
  });
});
