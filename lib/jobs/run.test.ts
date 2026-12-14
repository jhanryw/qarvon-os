// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { runJob, correlationIdFrom } = await import("@/lib/jobs/run");

let inserts: unknown[];
let updates: Array<Record<string, unknown>>;
let lockError: { code: string; message: string } | null;

beforeEach(() => {
  inserts = [];
  updates = [];
  lockError = null;
  const chain: Record<string, unknown> = {};
  Object.assign(chain, {
    eq: () => chain,
    is: () => chain,
    lt: () => chain,
    then: (resolve: (v: unknown) => void) => resolve({ error: null, count: 1 }),
  });
  createAdminClient.mockReturnValue({
    from: () => ({
      select: () => chain,
      update: (row: Record<string, unknown>) => (updates.push(row), chain),
      insert: async (row: unknown) => {
        inserts.push(row);
        return { error: Array.isArray(row) ? null : lockError };
      },
    }),
  });
});

describe("runJob (B10)", () => {
  const ok = { organizationId: "a", processed: 2, errorCode: null };
  const bad = { organizationId: "b", processed: 0, errorCode: "DATABASE_ERROR" };

  it("registra tentativa, contagem e resultado parcial por organização", async () => {
    const run = await runJob("j", "c", async () => ({ value: 1, outcomes: [ok, bad] }));
    expect(run).toMatchObject({ alreadyRunning: false, value: 1 });
    expect(inserts[0]).toMatchObject({ status: "RUNNING", attempt: 2 });
    expect(inserts[1]).toHaveLength(2);
    expect(updates.at(-1)).toMatchObject({ status: "PARTIAL", processed_count: 2 });
  });

  it("não executa o trabalho se já houver execução em andamento", async () => {
    lockError = { code: "23505", message: "dup" };
    const work = vi.fn();
    expect(await runJob("j", "c", work)).toMatchObject({ alreadyRunning: true });
    expect(work).not.toHaveBeenCalled();
  });

  it("grava só o código de erro, nunca a mensagem", async () => {
    await expect(
      runJob("j", "c", async () => {
        throw new Error("senha=segredo");
      }),
    ).rejects.toThrow();
    expect(updates.at(-1)).toMatchObject({ status: "FAILED", error_code: "UNEXPECTED_ERROR" });
    expect(JSON.stringify(updates)).not.toContain("segredo");
  });

  it("só aceita UUID como identificador de correlação", () => {
    const request = new Request("http://x", { headers: { "x-correlation-id": "'; drop" } });
    expect(correlationIdFrom(request)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
