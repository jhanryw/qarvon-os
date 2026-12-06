import { describe, expect, it, vi, beforeEach } from "vitest";
import { AppError } from "@/lib/errors";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { createLead, updateLead, getLeadDeletionBlockers, deleteLead } = await import(
  "@/lib/leads/mutations"
);

type FakeResponse = { data: unknown; error: unknown };

// Fake mínimo e específico para os padrões de query usados em mutations.ts
// (não é um mock genérico de Postgres) — cada chamada terminal
// (maybeSingle/single) consome a próxima resposta da fila, na ordem exata
// em que o código sob teste as invoca. insert()/update() gravam o payload
// recebido em `calls`, para verificar o que o código realmente enviou (não
// só o que o fake decide devolver).
function fakeSupabase(responses: FakeResponse[], rpcResponse?: FakeResponse) {
  let cursor = 0;
  const calls: { insert: unknown[]; update: unknown[]; rpc: unknown[] } = {
    insert: [],
    update: [],
    rpc: [],
  };
  const next = () => {
    const response = responses[cursor];
    cursor += 1;
    return Promise.resolve(response ?? { data: null, error: null });
  };
  const chain = {
    select: () => chain,
    eq: () => chain,
    neq: () => chain,
    limit: () => chain,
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
  const rpc = (fn: string, args: unknown) => {
    calls.rpc.push({ fn, args });
    return Promise.resolve(rpcResponse ?? { data: null, error: null });
  };
  return { client: { from: () => chain, rpc }, calls };
}

const TENANT = { organizationId: "org-1" };
const VALID_OWNER_ID = "11111111-1111-4111-8111-111111111111";
const VALID_SOURCE_ID = "22222222-2222-4222-8222-222222222222";
const LEAD_ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
  getTenantContext.mockResolvedValue(TENANT);
});

// createLead delega inteiramente a create_lead_with_pipeline (RPC) — owner/
// source/duplicidade de WhatsApp são revalidados DENTRO da RPC agora, não
// mais por queries separadas deste arquivo. Os testes simulam a resposta
// da RPC (sucesso ou marcador QARVON_*), não mais uma sequência de
// SELECTs.
describe("createLead", () => {
  it("cria um lead válido sem owner/source/whatsapp, chamando create_lead_with_pipeline", async () => {
    const fake = fakeSupabase([], {
      data: { id: LEAD_ID, name: "Lead Teste" },
      error: null,
    });
    createClient.mockResolvedValue(fake.client);

    const result = await createLead({ name: "Lead Teste" });
    expect(result).toEqual({ id: LEAD_ID, name: "Lead Teste" });
    expect(fake.calls.rpc[0]).toMatchObject({
      fn: "create_lead_with_pipeline",
      args: { p_lead: { name: "Lead Teste" } },
    });
  });

  it("ainda distingue sessão ausente (UNAUTHENTICATED) de sessão sem acesso (NO_ACCESS) via getTenantContext", async () => {
    getTenantContext.mockRejectedValueOnce(
      new AppError("UNAUTHENTICATED", "Sessão não autenticada."),
    );

    await expect(createLead({ name: "Lead Teste" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("rejeita owner de outra organização (QARVON_INVALID_OWNER)", async () => {
    const fake = fakeSupabase([], {
      data: null,
      error: { message: "QARVON_INVALID_OWNER" },
    });
    createClient.mockResolvedValue(fake.client);

    await expect(
      createLead({ name: "Lead Teste", ownerId: VALID_OWNER_ID }),
    ).rejects.toMatchObject({ code: "INVALID_OWNER" });
  });

  it("rejeita lead_source inválida/inativa (QARVON_INVALID_LEAD_SOURCE)", async () => {
    const fake = fakeSupabase([], {
      data: null,
      error: { message: "QARVON_INVALID_LEAD_SOURCE" },
    });
    createClient.mockResolvedValue(fake.client);

    await expect(
      createLead({ name: "Lead Teste", leadSourceId: VALID_SOURCE_ID }),
    ).rejects.toMatchObject({ code: "INVALID_LEAD_SOURCE" });
  });

  it("identifica WhatsApp duplicado no mesmo tenant (QARVON_DUPLICATE_WHATSAPP)", async () => {
    const fake = fakeSupabase([], {
      data: null,
      error: { message: "QARVON_DUPLICATE_WHATSAPP" },
    });
    createClient.mockResolvedValue(fake.client);

    await expect(
      createLead({ name: "Lead Teste", whatsapp: "84999999999" }),
    ).rejects.toMatchObject({ code: "DUPLICATE_WHATSAPP" });
  });

  it("permite criar quando owner e source são válidos e ativos", async () => {
    const fake = fakeSupabase([], {
      data: { id: LEAD_ID, name: "Lead Teste" },
      error: null,
    });
    createClient.mockResolvedValue(fake.client);

    const result = await createLead({
      name: "Lead Teste",
      ownerId: VALID_OWNER_ID,
      leadSourceId: VALID_SOURCE_ID,
    });
    expect(result).toMatchObject({ id: LEAD_ID });
    expect(fake.calls.rpc[0]).toMatchObject({
      args: {
        p_lead: {
          owner_id: VALID_OWNER_ID,
          lead_source_id: VALID_SOURCE_ID,
        },
      },
    });
  });

  it("sem pipeline default configurado, mapeia para NO_DEFAULT_PIPELINE", async () => {
    const fake = fakeSupabase([], {
      data: null,
      error: { message: "QARVON_NO_DEFAULT_PIPELINE" },
    });
    createClient.mockResolvedValue(fake.client);

    await expect(createLead({ name: "Lead Teste" })).rejects.toMatchObject({
      code: "NO_DEFAULT_PIPELINE",
    });
  });

  it("propaga erro real de banco como DATABASE_ERROR, sem mascarar", async () => {
    const fake = fakeSupabase([], {
      data: null,
      error: { message: "connection refused" },
    });
    createClient.mockResolvedValue(fake.client);

    await expect(createLead({ name: "Lead Teste" })).rejects.toMatchObject({
      code: "DATABASE_ERROR",
    });
  });
});

describe("updateLead", () => {
  it("não aceita organization_id no input (rejeitado pelo schema)", async () => {
    await expect(
      updateLead(LEAD_ID, {
        organization_id: "outra-org",
      }),
    ).rejects.toThrow();
  });

  it("retorna NOT_FOUND quando o lead não pertence ao tenant atual", async () => {
    const fake = fakeSupabase([
      { data: null, error: null }, // existence check: não encontrado
    ]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      updateLead(LEAD_ID, { note: "Editado" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("ignora o próprio lead na checagem de WhatsApp duplicado", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check: ok
      { data: null, error: null }, // duplicate check (excluindo o próprio id): nenhum outro
      { data: { id: LEAD_ID, whatsapp: "5584999999999" }, error: null }, // update
    ]);
    createClient.mockResolvedValue(fake.client);

    const result = await updateLead(LEAD_ID, { whatsapp: "84999999999" });
    expect(result).toMatchObject({ id: LEAD_ID });
    expect(fake.calls.update[0]).toEqual({ whatsapp: "5584999999999" });
  });

  it("aplica normalização nos campos alterados e não toca nos demais", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check
      { data: { id: LEAD_ID, email: "novo@qarvon.com" }, error: null }, // update
    ]);
    createClient.mockResolvedValue(fake.client);

    await updateLead(LEAD_ID, { email: "  Novo@Qarvon.COM  " });
    expect(fake.calls.update[0]).toEqual({ email: "novo@qarvon.com" });
  });

  it("trocar para o WhatsApp de outro lead do mesmo tenant é rejeitado", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check: ok
      { data: { id: "outro-lead-id" }, error: null }, // duplicate check: já existe em outro lead
    ]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      updateLead(LEAD_ID, { whatsapp: "84999999999" }),
    ).rejects.toMatchObject({ code: "DUPLICATE_WHATSAPP" });
  });

  // Regressão: updateLead() usava .single() no UPDATE final, que só detecta
  // "0 linhas afetadas" se o PostgREST devolver o 406 esperado — sem
  // checagem no lado do cliente. Se o servidor não devolver esse erro (ex.:
  // retorna array vazio com 200), single() deixa passar como sucesso com
  // data vazio/malformado. maybeSingle() + checagem explícita de `!data`
  // fecha essa lacuna independente do que o servidor realmente responde.
  it("nao considera sucesso quando o UPDATE nao afeta nenhuma linha (0 rows, sem erro do servidor)", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check: ok
      { data: null, error: null }, // update: 0 linhas, sem erro explícito do servidor
    ]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      updateLead(LEAD_ID, { name: "Novo Nome" }),
    ).rejects.toMatchObject({ code: "DATABASE_ERROR" });
  });

  it("propaga erro real do servidor quando o UPDATE falha explicitamente", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check: ok
      {
        data: null,
        error: { message: "permission denied for table leads", code: "42501" },
      }, // update: erro explícito
    ]);
    createClient.mockResolvedValue(fake.client);

    await expect(
      updateLead(LEAD_ID, { name: "Novo Nome" }),
    ).rejects.toMatchObject({ code: "DATABASE_ERROR" });
  });

  it("aplica um payload completo com múltiplos campos alterados de uma vez (cenário real de edição)", async () => {
    const fake = fakeSupabase([
      { data: { id: LEAD_ID }, error: null }, // existence check
      { data: { id: VALID_OWNER_ID }, error: null }, // owner check: pertence ao tenant
      {
        data: { id: LEAD_ID, name: "Jhanry Editado" },
        error: null,
      }, // update
    ]);
    createClient.mockResolvedValue(fake.client);

    await updateLead(LEAD_ID, {
      name: "Jhanry Editado",
      company: "Nova Empresa",
      ownerId: VALID_OWNER_ID,
      temperature: "HOT",
      nextAction: "Ligar amanhã",
    });

    expect(fake.calls.update[0]).toEqual({
      name: "Jhanry Editado",
      company: "Nova Empresa",
      owner_id: VALID_OWNER_ID,
      temperature: "HOT",
      next_action: "Ligar amanhã",
    });
  });
});

// RPC get_lead_deletion_blockers (migration 20261209140000) — mesmo
// racional de getClientDeletionBlockers (lib/clients/mutations.test.ts).
describe("getLeadDeletionBlockers", () => {
  it("chama a RPC e devolve só os motivos com blocking_count > 0", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        { reason: "deals", blocking_count: 0 },
        { reason: "proposals", blocking_count: 1 },
      ],
      error: null,
    });
    createClient.mockResolvedValue({ rpc });

    const result = await getLeadDeletionBlockers(LEAD_ID);

    expect(rpc).toHaveBeenCalledWith("get_lead_deletion_blockers", { p_lead_id: LEAD_ID });
    expect(result).toEqual([{ reason: "proposals", blockingCount: 1 }]);
  });
});

describe("deleteLead", () => {
  it("exclui o lead isolado pela organização do chamador", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: null });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await deleteLead(LEAD_ID);

    expect(from).toHaveBeenCalledWith("leads");
    expect(eqId).toHaveBeenCalledWith("id", LEAD_ID);
    expect(eqOrg).toHaveBeenCalledWith("organization_id", "org-1");
  });

  it("mapeia violação de FK (23503) para HAS_DEPENDENCIES", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1" });
    const eqOrg = vi.fn().mockResolvedValue({ error: { code: "23503", message: "fk violation" } });
    const eqId = vi.fn(() => ({ eq: eqOrg }));
    const del = vi.fn(() => ({ eq: eqId }));
    const from = vi.fn(() => ({ delete: del }));
    createClient.mockResolvedValue({ from });

    await expect(deleteLead(LEAD_ID)).rejects.toMatchObject({ code: "HAS_DEPENDENCIES" });
  });
});
