import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { getMetaMarketingClientForOrganization } = vi.hoisted(() => ({
  getMetaMarketingClientForOrganization: vi.fn(),
}));
vi.mock("@/lib/meta-marketing/integration", () => ({ getMetaMarketingClientForOrganization }));

const { startSync, finishSync, runIncrementalSync, runHistoricalImport, listAllAdAccountsDueForSync } = await import(
  "@/lib/meta-marketing/sync"
);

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
    lte: () => chain,
    gte: () => chain,
    not: () => chain,
    is: () => chain,
    or: () => chain,
    in: () => chain,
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
        { data: null, error: null }, // baixa sync_requested_at (só no fim)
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
        { data: null, error: null }, // baixa sync_requested_at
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

describe("runHistoricalImport", () => {
  it("importa um único chunk (months: 1) e grava chunks_total/chunks_completed a cada etapa", async () => {
    getMetaMarketingClientForOrganization.mockResolvedValue(fakeMetaClient());

    const updateCalls: unknown[] = [];
    const responses: FakeResponse[] = [
      { data: { id: AD_ACCOUNT_ID }, error: null }, // startSync -> assertAdAccountUsable
      { data: null, error: null }, // startSync -> releaseStaleRunningLock
      { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null }, // startSync -> insert sync_log
      { data: AD_ACCOUNT_ROW, error: null }, // assertAdAccountUsable (2ª vez, dentro do try)
      { data: null, error: null }, // updateHistoricalImportProgress (0/1)
      { data: [], error: null }, // metaIdMap campaigns
      { data: [], error: null }, // metaIdMap ad_sets
      { data: [], error: null }, // metaIdMap ads
      { data: null, error: null }, // updateHistoricalImportProgress (1/1)
      { data: null, error: null }, // touchLastSyncedAt
      { data: { id: SYNC_LOG_ID, status: "SUCCESS" }, error: null }, // finishSync
    ];
    let cursor = 0;
    const next = () => Promise.resolve(responses[cursor++] ?? { data: null, error: null });
    const chain = {
      select: () => chain,
      eq: () => chain,
      lt: () => chain,
      not: () => chain,
      or: () => chain,
      in: () => chain,
      insert: () => chain,
      update: (payload: unknown) => {
        updateCalls.push(payload);
        return chain;
      },
      upsert: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: next,
      single: next,
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => next().then(resolve, reject),
    };
    createAdminClient.mockReturnValue({ from: () => chain });

    const result = await runHistoricalImport(AD_ACCOUNT_ID, { months: 1 });

    expect(result.syncLog.status).toBe("SUCCESS");
    expect(result.chunkErrors).toEqual([]);

    const progressUpdates = updateCalls.filter(
      (payload): payload is { chunks_total: number; chunks_completed: number } =>
        typeof payload === "object" && payload !== null && "chunks_total" in payload,
    );
    expect(progressUpdates).toEqual([
      { chunks_total: 1, chunks_completed: 0 },
      { chunks_total: 1, chunks_completed: 1 },
    ]);
  });

  it("marca como FAILED e registra o erro do chunk (nunca lança) quando um intervalo falha", async () => {
    getMetaMarketingClientForOrganization.mockResolvedValue(
      fakeMetaClient({ getInsights: vi.fn().mockRejectedValue(new Error("Meta API indisponível")) }),
    );
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // startSync -> assertAdAccountUsable
        { data: null, error: null }, // startSync -> releaseStaleRunningLock
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null }, // startSync -> insert sync_log
        { data: AD_ACCOUNT_ROW, error: null }, // assertAdAccountUsable (2ª vez)
        { data: null, error: null }, // updateHistoricalImportProgress (0/1)
        { data: [], error: null }, // metaIdMap campaigns
        { data: [], error: null }, // metaIdMap ad_sets
        { data: [], error: null }, // metaIdMap ads
        { data: null, error: null }, // updateHistoricalImportProgress (1/1)
        { data: null, error: null }, // touchLastSyncedAt
        { data: { id: SYNC_LOG_ID, status: "FAILED", error: "1 intervalo(s) falharam" }, error: null }, // finishSync
      ]),
    );

    const result = await runHistoricalImport(AD_ACCOUNT_ID, { months: 1 });

    expect(result.syncLog.status).toBe("FAILED");
    expect(result.chunkErrors).toHaveLength(1);
    expect(result.chunkErrors[0]).toContain("Falha ao importar um intervalo histórico.");
  });

  // Regressão do bug real encontrado nesta auditoria (relato do
  // proprietário: importação de 365 dias respondeu com mensagem
  // genérica sem indicar falha real). runHistoricalImport nunca lança —
  // uma falha ANTES do primeiro chunk (aqui: token rejeitado pela Meta)
  // é capturada no catch externo e vira syncLog.status "FAILED" com
  // chunkErrors ainda vazio (nenhum chunk chegou a rodar). A Server
  // Action (runHistoricalImportAction) checava só chunkErrors.length,
  // então reportava SUCESSO para a UI mesmo com a importação totalmente
  // falha — corrigido para também checar syncLog.status.
  it("falha ANTES do primeiro chunk deixa chunkErrors vazio mas syncLog.status FAILED — nunca confundir com sucesso", async () => {
    getMetaMarketingClientForOrganization.mockRejectedValue(
      new (await import("@/lib/errors")).AppError("META_AUTH_ERROR", "Token rejeitado pela Meta."),
    );
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: { id: AD_ACCOUNT_ID }, error: null }, // startSync -> assertAdAccountUsable
        { data: null, error: null }, // startSync -> releaseStaleRunningLock
        { data: { id: SYNC_LOG_ID, status: "RUNNING" }, error: null }, // startSync -> insert sync_log
        { data: AD_ACCOUNT_ROW, error: null }, // assertAdAccountUsable (2ª vez, dentro do try)
        // getMetaMarketingClientForOrganization lança aqui, antes de
        // qualquer chunk — só resta o finishSync do catch externo:
        { data: { id: SYNC_LOG_ID, status: "FAILED", error: "Token rejeitado pela Meta." }, error: null },
      ]),
    );

    const result = await runHistoricalImport(AD_ACCOUNT_ID, { months: 1 });

    expect(result.syncLog.status).toBe("FAILED");
    expect(result.chunkErrors).toEqual([]);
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

// Usada só pelo endpoint de sincronização agendada (sem sessão de
// usuário) — nunca passa por getTenantContext, por isso não usa TENANT.
describe("listAllAdAccountsDueForSync", () => {
  it("retorna lista vazia sem consultar organizações quando nenhuma conta está pendente", async () => {
    createAdminClient.mockReturnValue(fakeSupabase([{ data: [], error: null }]));

    const result = await listAllAdAccountsDueForSync(60);
    expect(result).toEqual([]);
  });

  it("não repete, antes do intervalo, uma conta que acabou de tentar (mesmo com falha)", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: [{ id: "a", organization_id: "o" }, { id: "b", organization_id: "o" }], error: null },
        { data: [{ id: "o", timezone: "America/Sao_Paulo" }], error: null },
        { data: [{ ad_account_id: "a" }], error: null },
      ]),
    );

    expect((await listAllAdAccountsDueForSync(60)).map((d) => d.adAccount.id)).toEqual(["b"]);
  });

  it("junta cada conta pendente ao fuso horário da própria organização", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        {
          data: [
            { id: "acc-1", organization_id: "org-1" },
            { id: "acc-2", organization_id: "org-2" },
          ],
          error: null,
        },
        {
          data: [
            { id: "org-1", timezone: "America/Sao_Paulo" },
            { id: "org-2", timezone: "America/Fortaleza" },
          ],
          error: null,
        },
      ]),
    );

    const result = await listAllAdAccountsDueForSync(60);
    expect(result).toEqual([
      { adAccount: { id: "acc-1", organization_id: "org-1" }, organizationTimezone: "America/Sao_Paulo" },
      { adAccount: { id: "acc-2", organization_id: "org-2" }, organizationTimezone: "America/Fortaleza" },
    ]);
  });

  it("propaga falha de banco ao consultar contas pendentes", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([{ data: null, error: { code: "08000", message: "connection error" } }]),
    );

    await expect(listAllAdAccountsDueForSync(60)).rejects.toMatchObject({ code: "DATABASE_ERROR" });
  });
});
