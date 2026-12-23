import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: vi.fn() }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

vi.mock("@/lib/meta-marketing/integration", () => ({ getMetaMarketingClientForOrganization: vi.fn() }));

const { listAllAdAccountsDueForSync } = await import("@/lib/meta-marketing/sync");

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

beforeEach(() => {
  createAdminClient.mockReset();
});

// O ciclo de execução (reserva, lotes, retomada, concorrência) é testado contra Postgres real em
// sync-flow.integration.test.ts; as regras do plano, em sync-plan.test.ts.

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
