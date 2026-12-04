import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { getMetaMarketingClientForOrganization } = vi.hoisted(() => ({
  getMetaMarketingClientForOrganization: vi.fn(),
}));
vi.mock("@/lib/meta-marketing/integration", () => ({ getMetaMarketingClientForOrganization }));

const { startSync, finishSync, runIncrementalSync } = await import("@/lib/meta-marketing/sync");

type FakeResponse = { data: unknown; error: unknown };

// Mesmo padrão de fakeSupabase em lib/clients/mutations.test.ts, com os
// métodos extras que a evolução da sincronização passou a usar
// (upsert/order/limit/not/or) — cada chamada ao banco consome a próxima
// resposta da fila, na ordem em que o código de produção as faz.
function fakeSupabase(responses: FakeResponse[]) {
  let cursor = 0;
  const next = () => {
    const response = responses[cursor];
    cursor += 1;
    return Promise.resolve(response ?? { data: null, error: null });
  };
  const chain = {
    select: () => chain,
    eq: () => chain,
    lt: () => chain,
    not: () => chain,
    or: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: next,
    single: next,
    // Torna o chain "thenable": chamadas que não terminam em
    // maybeSingle()/single() (ex.: select().eq().eq(), esperando um
    // array) dependem do comportamento real do PostgrestFilterBuilder,
    // que resolve como Promise sem precisar de um método terminal.
    then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => next().then(resolve, reject),
  };
  return { from: () => chain };
}

const TENANT = { organizationId: "org-1", organization: { timezone: "America/Sao_Paulo" } };
const AD_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
const SYNC_LOG_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  getTenantContext.mockReset();
  createAdminClient.mockReset();
  getTenantContext.mockResolvedValue(TENANT);
});

describe("startSync", () => {
  it("rejeita conta de anúncio de outra organização como NOT_FOUND", async () => {
    createAdminClient.mockReturnValue(fakeSupabase([{ data: null, error: null }]));

    await expect(startSync(AD_ACCOUNT_ID)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("inicia a sincronização com status RUNNING", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // assertAdAccountUsable
        { data: null, error: null }, // releaseStaleRunningLock (nada travado)
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null },
      ]),
    );

    const result = await startSync(AD_ACCOUNT_ID);
    expect(result).toEqual({ id: SYNC_LOG_ID, status: "RUNNING" });
  });

  it("libera automaticamente um lock RUNNING travado (processo interrompido) antes de iniciar uma nova sincronização", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // assertAdAccountUsable
        { data: null, error: null }, // releaseStaleRunningLock: UPDATE encontra e resolve o lock travado
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null }, // insert sync_log tem sucesso agora
      ]),
    );

    const result = await startSync(AD_ACCOUNT_ID);
    expect(result).toEqual({ id: SYNC_LOG_ID, status: "RUNNING" });
  });

  it("propaga falha de banco ao tentar liberar um lock travado, sem tentar iniciar uma nova sincronização", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // assertAdAccountUsable
        { data: null, error: { code: "08000", message: "connection error" } }, // releaseStaleRunningLock falha
      ]),
    );

    await expect(startSync(AD_ACCOUNT_ID)).rejects.toMatchObject({ code: "DATABASE_ERROR" });
  });

  it("traduz violação do lock de concorrência (23505) em SYNC_ALREADY_RUNNING", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null },
        { data: null, error: null }, // releaseStaleRunningLock (lock ainda recente, nada liberado)
        { data: null, error: { code: "23505", message: "duplicate key" } },
      ]),
    );

    await expect(startSync(AD_ACCOUNT_ID)).rejects.toMatchObject({
      code: "SYNC_ALREADY_RUNNING",
    });
  });

  it("distingue outros erros de banco (DATABASE_ERROR) da violação de lock", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null },
        { data: null, error: null }, // releaseStaleRunningLock
        { data: null, error: { code: "08000", message: "connection error" } },
      ]),
    );

    await expect(startSync(AD_ACCOUNT_ID)).rejects.toMatchObject({
      code: "DATABASE_ERROR",
    });
  });
});

// Cliente Meta fake cujos métodos retornam listas vazias por padrão —
// cobre o "caminho feliz" sem precisar simular dados reais da API
// (nenhuma chamada HTTP acontece: o client inteiro é mockado).
function fakeMetaClient(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    listAdAccounts: vi.fn().mockResolvedValue([]),
    listCampaigns: vi.fn().mockResolvedValue([]),
    listAdSets: vi.fn().mockResolvedValue([]),
    listAds: vi.fn().mockResolvedValue([]),
    getInsights: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

const AD_ACCOUNT_ROW = {
  id: AD_ACCOUNT_ID,
  organization_id: TENANT.organizationId,
  meta_account_id: "123456",
  last_synced_at: null,
};

describe("runIncrementalSync", () => {
  it("sincroniza com sucesso quando não há entidades/métricas novas (caminho feliz)", async () => {
    getMetaMarketingClientForOrganization.mockResolvedValue(fakeMetaClient());
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // startSync -> assertAdAccountUsable
        { data: null, error: null }, // startSync -> releaseStaleRunningLock
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null }, // startSync -> insert sync_log
        { data: AD_ACCOUNT_ROW, error: null }, // assertAdAccountUsable (2ª vez, dentro do try)
        { data: [], error: null }, // metaIdMap campaigns
        { data: [], error: null }, // metaIdMap ad_sets
        { data: [], error: null }, // metaIdMap ads
        { data: null, error: null }, // touchLastSyncedAt
        { data: { id: SYNC_LOG_ID, status: "SUCCESS" }, error: null }, // finishSync
      ]),
    );

    const result = await runIncrementalSync(AD_ACCOUNT_ID);
    expect(result).toEqual({ id: SYNC_LOG_ID, status: "SUCCESS" });
  });

  it("marca a sincronização como FAILED (nunca lança) quando a integração não está configurada", async () => {
    const { AppError } = await import("@/lib/errors");
    getMetaMarketingClientForOrganization.mockRejectedValue(
      new AppError("META_NOT_CONFIGURED", "A integração com a Meta Marketing API não está ativa para esta organização."),
    );
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // startSync
        { data: null, error: null }, // startSync -> releaseStaleRunningLock
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null },
        { data: AD_ACCOUNT_ROW, error: null }, // assertAdAccountUsable (2ª vez)
        {
          data: { id: SYNC_LOG_ID, status: "FAILED", error: "A integração com a Meta Marketing API não está ativa para esta organização." },
          error: null,
        }, // finishSync
      ]),
    );

    const result = await runIncrementalSync(AD_ACCOUNT_ID);
    expect(result.status).toBe("FAILED");
    expect(result.error).toContain("não está ativa");
  });

  it("rejeita como SYNC_ALREADY_RUNNING sem tentar sincronizar quando já há uma sincronização em andamento", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null },
        { data: null, error: null }, // releaseStaleRunningLock
        { data: null, error: { code: "23505", message: "duplicate key" } },
      ]),
    );

    await expect(runIncrementalSync(AD_ACCOUNT_ID)).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    expect(getMetaMarketingClientForOrganization).not.toHaveBeenCalled();
  });
});

describe("finishSync", () => {
  it("marca como SUCCESS sem mensagem de erro", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([{ data: { id: SYNC_LOG_ID, status: "SUCCESS" }, error: null }]),
    );

    const result = await finishSync(SYNC_LOG_ID, { status: "SUCCESS" });
    expect(result).toEqual({ id: SYNC_LOG_ID, status: "SUCCESS" });
  });

  it("rejeita como NOT_FOUND quando a sincronização não existe ou já foi concluída", async () => {
    createAdminClient.mockReturnValue(fakeSupabase([{ data: null, error: null }]));

    await expect(
      finishSync(SYNC_LOG_ID, { status: "FAILED", error: "timeout" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
