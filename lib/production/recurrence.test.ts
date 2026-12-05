// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { generateRecurringProductionTasksForAllOrganizations } = await import("@/lib/production/recurrence");

type FakeResponse = { data: unknown; error: unknown };

// Mesmo padrão de fakeSupabase em lib/meta-marketing/sync.test.ts — cada
// chamada ao banco consome a próxima resposta da fila, na ordem em que o
// código de produção as faz. Ordem aqui, por organização: organizations
// (uma chamada só, no início), depois por org: production_tasks (select
// candidatas), production_stages (primeira etapa ativa), production_tasks
// (upsert).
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
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    upsert: () => chain,
    maybeSingle: next,
    then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => next().then(resolve, reject),
  };
  return { from: () => chain };
}

const ROOT_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const STAGE_ID = "33333333-3333-4333-8333-333333333333";
const CLIENT_ID = "44444444-4444-4444-8444-444444444444";

function baseTask(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: ROOT_ID,
    organization_id: ORG_ID,
    client_id: CLIENT_ID,
    stage_id: STAGE_ID,
    responsible_profile_id: null,
    title: "Post semanal",
    description: null,
    script: null,
    content_type: null,
    priority: "MEDIUM",
    production_deadline: null,
    capture_date: null,
    publish_date: "2026-01-10",
    recurrence_anchor_date: "2026-01-10",
    drive_links: ["https://drive.google.com/old"],
    recurrence_type: "WEEKLY",
    recurrence_source_task_id: null,
    archived_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  createAdminClient.mockReset();
});

describe("generateRecurringProductionTasksForAllOrganizations", () => {
  it("gera a próxima ocorrência quando a data de referência + intervalo já chegou", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: [{ id: ORG_ID, timezone: "America/Sao_Paulo" }], error: null }, // organizations
        { data: [baseTask()], error: null }, // production_tasks candidatas
        { data: { id: STAGE_ID }, error: null }, // production_stages (primeira ativa)
        { data: [{ id: "novo-id" }], error: null }, // upsert
      ]),
    );

    // "hoje" é controlado pelo relógio real do teste — a tarefa base tem
    // anchor 2026-01-10 (passado), então a próxima (2026-01-17) sempre
    // está vencida nestes testes, independente de quando rodarem.
    const results = await generateRecurringProductionTasksForAllOrganizations();

    expect(results).toEqual([{ organizationId: ORG_ID, created: 1, error: null }]);
  });

  it("não gera quando recurrence_type da última ocorrência é NONE (recorrência desativada)", async () => {
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: [{ id: ORG_ID, timezone: "America/Sao_Paulo" }], error: null },
        { data: [baseTask({ recurrence_type: "NONE" })], error: null },
      ]),
    );

    const results = await generateRecurringProductionTasksForAllOrganizations();
    expect(results).toEqual([{ organizationId: ORG_ID, created: 0, error: null }]);
  });

  it("não gera quando a próxima ocorrência ainda não está vencida", async () => {
    const farFuture = new Date();
    farFuture.setDate(farFuture.getDate() + 300);
    const futureAnchor = farFuture.toISOString().slice(0, 10);

    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: [{ id: ORG_ID, timezone: "America/Sao_Paulo" }], error: null },
        { data: [baseTask({ publish_date: futureAnchor, recurrence_anchor_date: futureAnchor })], error: null },
      ]),
    );

    const results = await generateRecurringProductionTasksForAllOrganizations();
    expect(results).toEqual([{ organizationId: ORG_ID, created: 0, error: null }]);
  });

  it("considera só a ÚLTIMA ocorrência da série (maior recurrence_anchor_date) para decidir a próxima geração", async () => {
    const generated = baseTask({
      id: "55555555-5555-4555-8555-555555555555",
      publish_date: "2026-01-17",
      recurrence_anchor_date: "2026-01-17",
      recurrence_source_task_id: ROOT_ID,
    });
    createAdminClient.mockReturnValue(
      fakeSupabase([
        { data: [{ id: ORG_ID, timezone: "America/Sao_Paulo" }], error: null },
        { data: [baseTask(), generated], error: null }, // raiz + 1 ocorrência gerada
        { data: { id: STAGE_ID }, error: null },
        { data: [{ id: "novo-id" }], error: null },
      ]),
    );

    const results = await generateRecurringProductionTasksForAllOrganizations();
    expect(results).toEqual([{ organizationId: ORG_ID, created: 1, error: null }]);
  });

  it("isola a falha de uma organização sem interromper as demais", async () => {
    createAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "organizations") {
          return {
            select: () =>
              Promise.resolve({
                data: [
                  { id: "org-a", timezone: "America/Sao_Paulo" },
                  { id: "org-b", timezone: "America/Sao_Paulo" },
                ],
                error: null,
              }),
          };
        }
        if (table === "production_tasks") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            or: () => chain,
            upsert: () => chain,
            then: (resolve: (value: unknown) => void) =>
              resolve({ data: null, error: { message: "Falha ao consultar tarefas recorrentes." } }),
          };
          return chain;
        }
        return { select: () => Promise.resolve({ data: null, error: null }) };
      },
    });

    const results = await generateRecurringProductionTasksForAllOrganizations();
    expect(results).toEqual([
      { organizationId: "org-a", created: 0, error: "Falha ao consultar tarefas recorrentes." },
      { organizationId: "org-b", created: 0, error: "Falha ao consultar tarefas recorrentes." },
    ]);
  });
});
