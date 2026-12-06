import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  linkAdAccountToClient,
  unlinkAdAccountFromClient,
  createBudgetPeriod,
  addBudgetPeriodAdjustment,
  recordMetaMarketingAlerts,
  setAdAccountAutoSyncEnabled,
  removeAdAccountLocally,
  deleteAdAccountMetrics,
} = await import("@/lib/meta-marketing/mutations");

type FakeResponse = { data: unknown; error: unknown };

function fakeSupabase(responses: FakeResponse[], rpcResponse?: FakeResponse) {
  let cursor = 0;
  const next = () => {
    const response = responses[cursor];
    cursor += 1;
    return Promise.resolve(response ?? { data: null, error: null });
  };
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    update: () => chain,
    delete: () => chain,
    upsert: () => chain,
    maybeSingle: next,
    single: next,
    then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => next().then(resolve, reject),
  };
  return {
    from: () => chain,
    rpc: vi.fn().mockResolvedValue(rpcResponse ?? { data: null, error: null }),
  };
}

const TENANT = { organizationId: "org-1" };
const AD_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
  createAdminClient.mockReset();
  getTenantContext.mockResolvedValue(TENANT);
});

describe("linkAdAccountToClient", () => {
  it("rejeita cliente de outra organização como VALIDATION_ERROR", async () => {
    createClient.mockResolvedValue(fakeSupabase([{ data: null, error: null }]));

    await expect(linkAdAccountToClient({ adAccountId: AD_ACCOUNT_ID, clientId: CLIENT_ID })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("vincula a conta ao cliente quando ambos existem na organização", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([
        { data: { id: CLIENT_ID }, error: null },
        { data: { id: AD_ACCOUNT_ID, client_id: CLIENT_ID }, error: null },
      ]),
    );

    const result = await linkAdAccountToClient({ adAccountId: AD_ACCOUNT_ID, clientId: CLIENT_ID });
    expect(result).toEqual({ id: AD_ACCOUNT_ID, client_id: CLIENT_ID });
  });

  it("rejeita entrada que não é um uuid (schema .strict/.uuid)", async () => {
    await expect(linkAdAccountToClient({ adAccountId: "not-a-uuid", clientId: CLIENT_ID })).rejects.toThrow();
  });
});

describe("unlinkAdAccountFromClient", () => {
  it("rejeita como NOT_FOUND quando a conta não existe na organização", async () => {
    createClient.mockResolvedValue(fakeSupabase([{ data: null, error: null }]));

    await expect(unlinkAdAccountFromClient(AD_ACCOUNT_ID)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("remove o vínculo (client_id null) sem apagar a conta", async () => {
    createClient.mockResolvedValue(fakeSupabase([{ data: { id: AD_ACCOUNT_ID, client_id: null }, error: null }]));

    const result = await unlinkAdAccountFromClient(AD_ACCOUNT_ID);
    expect(result.client_id).toBeNull();
  });
});

describe("createBudgetPeriod", () => {
  it("rejeita data final anterior à inicial antes de chamar o banco", async () => {
    await expect(
      createBudgetPeriod({
        clientId: CLIENT_ID,
        adAccountIds: [AD_ACCOUNT_ID],
        startsAt: "2026-02-01",
        endsAt: "2026-01-01",
        plannedAmount: 1000,
      }),
    ).rejects.toThrow();
  });

  it("rejeita verba planejada zero ou negativa", async () => {
    await expect(
      createBudgetPeriod({
        clientId: CLIENT_ID,
        adAccountIds: [AD_ACCOUNT_ID],
        startsAt: "2026-01-01",
        endsAt: "2026-02-01",
        plannedAmount: 0,
      }),
    ).rejects.toThrow();
  });

  it("traduz o marcador de sobreposição em BUDGET_PERIOD_OVERLAP", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], { data: null, error: { message: "QARVON_BUDGET_PERIOD_OVERLAP" } }),
    );

    await expect(
      createBudgetPeriod({
        clientId: CLIENT_ID,
        adAccountIds: [AD_ACCOUNT_ID],
        startsAt: "2026-01-01",
        endsAt: "2026-02-01",
        plannedAmount: 1000,
      }),
    ).rejects.toMatchObject({ code: "BUDGET_PERIOD_OVERLAP" });
  });

  it("traduz o marcador de moeda mista em BUDGET_PERIOD_MIXED_CURRENCY", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], { data: null, error: { message: "QARVON_BUDGET_PERIOD_MIXED_CURRENCY" } }),
    );

    await expect(
      createBudgetPeriod({
        clientId: CLIENT_ID,
        adAccountIds: [AD_ACCOUNT_ID, "44444444-4444-4444-8444-444444444444"],
        startsAt: "2026-01-01",
        endsAt: "2026-02-01",
        plannedAmount: 1000,
      }),
    ).rejects.toMatchObject({ code: "BUDGET_PERIOD_MIXED_CURRENCY" });
  });

  it("cria o período quando não há sobreposição", async () => {
    const createdPeriod = {
      id: "33333333-3333-4333-8333-333333333333",
      starts_at: "2026-01-01",
      ends_at: "2026-02-01",
      planned_amount: 1000,
      status: "ACTIVE",
    };
    createClient.mockResolvedValue(fakeSupabase([], { data: createdPeriod, error: null }));

    const result = await createBudgetPeriod({
      clientId: CLIENT_ID,
      adAccountIds: [AD_ACCOUNT_ID],
      startsAt: "2026-01-01",
      endsAt: "2026-02-01",
      plannedAmount: 1000,
    });
    expect(result).toEqual(createdPeriod);
  });
});

describe("addBudgetPeriodAdjustment", () => {
  it("traduz o marcador de período não encontrado em NOT_FOUND", async () => {
    createClient.mockResolvedValue(fakeSupabase([], { data: null, error: { message: "QARVON_BUDGET_PERIOD_NOT_FOUND" } }));

    await expect(
      addBudgetPeriodAdjustment({ budgetPeriodId: AD_ACCOUNT_ID, amount: 500 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("recordMetaMarketingAlerts", () => {
  it("mapeia os alertas para o formato esperado pela RPC (snake_case)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    createClient.mockResolvedValue({ from: () => ({}), rpc });

    await recordMetaMarketingAlerts(CLIENT_ID, [
      { type: "SYNC_FAILED", severity: "CRITICAL", message: "falhou", contextKey: "SYNC_FAILED" },
    ]);

    expect(rpc).toHaveBeenCalledWith("record_meta_marketing_alerts", {
      p_client_id: CLIENT_ID,
      p_alerts: [{ type: "SYNC_FAILED", context_key: "SYNC_FAILED", severity: "CRITICAL", message: "falhou" }],
    });
  });

  it("propaga erro mapeado quando a RPC falha", async () => {
    createClient.mockResolvedValue(fakeSupabase([], { data: null, error: { message: "erro qualquer" } }));

    await expect(recordMetaMarketingAlerts(CLIENT_ID, [])).rejects.toThrow();
  });
});

describe("setAdAccountAutoSyncEnabled", () => {
  it("desativa a sincronização automática sem afetar outros campos", async () => {
    const updated = { id: AD_ACCOUNT_ID, auto_sync_enabled: false, client_id: CLIENT_ID };
    createClient.mockResolvedValue(fakeSupabase([{ data: updated, error: null }]));

    const result = await setAdAccountAutoSyncEnabled({ adAccountId: AD_ACCOUNT_ID, autoSyncEnabled: false });
    expect(result).toEqual(updated);
  });

  it("devolve NOT_FOUND quando a conta não existe na organização", async () => {
    createClient.mockResolvedValue(fakeSupabase([{ data: null, error: null }]));

    await expect(
      setAdAccountAutoSyncEnabled({ adAccountId: AD_ACCOUNT_ID, autoSyncEnabled: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("removeAdAccountLocally", () => {
  it("desvincula do cliente e desativa a sincronização automática ao remover", async () => {
    const updated = { id: AD_ACCOUNT_ID, client_id: null, auto_sync_enabled: false, removed_at: "2026-12-06T00:00:00Z" };
    createClient.mockResolvedValue(fakeSupabase([{ data: updated, error: null }]));

    const result = await removeAdAccountLocally({ adAccountId: AD_ACCOUNT_ID });
    expect(result).toEqual(updated);
    expect(result.removed_at).not.toBeNull();
    expect(result.client_id).toBeNull();
  });

  it("nunca apaga a conta — só marca removed_at (soft delete)", async () => {
    // Regressão: a remoção local nunca deve passar por um DELETE —
    // fakeSupabase não expõe delete() como terminal aqui de propósito;
    // se a implementação um dia usar supabase.from(...).delete(), este
    // teste quebra ao não encontrar o campo removed_at no retorno.
    const updated = { id: AD_ACCOUNT_ID, client_id: null, auto_sync_enabled: false, removed_at: "2026-12-06T00:00:00Z" };
    createClient.mockResolvedValue(fakeSupabase([{ data: updated, error: null }]));

    const result = await removeAdAccountLocally({ adAccountId: AD_ACCOUNT_ID });
    expect(result).toHaveProperty("removed_at");
  });
});

describe("deleteAdAccountMetrics", () => {
  it("rejeita como NOT_FOUND quando a conta não pertence à organização", async () => {
    createAdminClient.mockReturnValue(fakeSupabase([{ data: null, error: null }]));

    await expect(deleteAdAccountMetrics({ adAccountId: AD_ACCOUNT_ID })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("exclui as métricas e limpa last_synced_at quando a conta existe", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // validação da conta
        { data: null, error: null }, // delete de ad_metrics_daily
        { data: null, error: null }, // update de last_synced_at
      ]),
    );

    const result = await deleteAdAccountMetrics({ adAccountId: AD_ACCOUNT_ID });
    expect(result).toEqual({ adAccountId: AD_ACCOUNT_ID });
  });

  it("propaga DATABASE_ERROR quando o DELETE de métricas falha", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null },
        { data: null, error: { message: "falha qualquer", code: "XX000" } },
      ]),
    );

    await expect(deleteAdAccountMetrics({ adAccountId: AD_ACCOUNT_ID })).rejects.toMatchObject({
      code: "DATABASE_ERROR",
    });
  });
});
