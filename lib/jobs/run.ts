import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";

// B10 — registra cada execução em job_runs e impede execução global
// concorrente. A idempotência do trabalho continua sendo garantida pelos
// índices únicos de cada rotina; isto é observabilidade e exclusão mútua.
export const STALE_JOB_MINUTES = 30;

export interface JobOrgOutcome {
  organizationId: string;
  processed: number;
  errorCode: string | null;
}

export interface JobRunSummary<T> {
  alreadyRunning: boolean;
  correlationId: string;
  value?: T;
}

interface JobRunsClient {
  from(table: "job_runs"): {
    insert(rows: unknown): PromiseLike<{ error: { code?: string; message: string } | null }>;
    update(row: unknown): {
      eq(column: string, value: string): {
        is(column: string, value: null): {
          eq(column: string, value: string): PromiseLike<{ error: { message: string } | null }> & {
            lt(column: string, value: string): PromiseLike<{ error: { message: string } | null }>;
          };
        };
      };
    };
    select(columns: string, options: { count: "exact"; head: true }): {
      eq(column: string, value: string): {
        is(column: string, value: null): PromiseLike<{ count: number | null; error: unknown }>;
      };
    };
  };
}

export function sanitizedErrorCode(error: unknown): string {
  return error instanceof AppError ? error.code : "UNEXPECTED_ERROR";
}

// x-correlation-id (UUID) identifica uma reexecução; o número da tentativa
// é derivado das execuções anteriores com o mesmo identificador.
export function correlationIdFrom(request: Request): string {
  const header = request.headers.get("x-correlation-id");
  return header && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(header)
    ? header.toLowerCase()
    : randomUUID();
}

export async function runJob<T>(
  jobName: string,
  correlationId: string,
  work: () => Promise<{ value: T; outcomes: JobOrgOutcome[] }>,
): Promise<JobRunSummary<T>> {
  const db = createAdminClient() as unknown as JobRunsClient;
  const startedAt = new Date();

  // libera o lock de uma execução interrompida (container reiniciado)
  await db
    .from("job_runs")
    .update({ status: "FAILED", finished_at: startedAt.toISOString(), error_code: "ABANDONED" })
    .eq("job_name", jobName)
    .is("organization_id", null)
    .eq("status", "RUNNING")
    .lt("started_at", new Date(startedAt.getTime() - STALE_JOB_MINUTES * 60_000).toISOString());

  const previous = await db
    .from("job_runs")
    .select("id", { count: "exact", head: true })
    .eq("correlation_id", correlationId)
    .is("organization_id", null);
  const attempt = (previous.count ?? 0) + 1;

  const base = { job_name: jobName, correlation_id: correlationId, attempt, started_at: startedAt.toISOString() };
  const { error: lockError } = await db.from("job_runs").insert({ ...base, status: "RUNNING" });
  if (lockError) {
    if (lockError.code === "23505") return { alreadyRunning: true, correlationId };
    throw new AppError("DATABASE_ERROR", "Falha ao registrar a execução do job.", lockError);
  }

  async function finish(status: string, processed: number, errorCode: string | null) {
    const finishedAt = new Date();
    const { error } = await db
      .from("job_runs")
      .update({
        status,
        finished_at: finishedAt.toISOString(),
        duration_ms: finishedAt.getTime() - startedAt.getTime(),
        processed_count: processed,
        error_code: errorCode,
      })
      .eq("correlation_id", correlationId)
      .is("organization_id", null)
      .eq("status", "RUNNING");
    if (error) console.error(`runJob(${jobName}): falha ao encerrar execução ${correlationId}`, error.message);
  }

  let result: { value: T; outcomes: JobOrgOutcome[] };
  try {
    result = await work();
  } catch (error) {
    await finish("FAILED", 0, sanitizedErrorCode(error));
    throw error;
  }

  const { value, outcomes } = result;
  const failed = outcomes.filter((o) => o.errorCode).length;
  const processed = outcomes.reduce((total, o) => total + o.processed, 0);
  if (outcomes.length) {
    const finishedAt = new Date();
    const { error } = await db.from("job_runs").insert(
      outcomes.map((o) => ({
        ...base,
        organization_id: o.organizationId,
        status: o.errorCode ? "FAILED" : "SUCCESS",
        finished_at: finishedAt.toISOString(),
        duration_ms: finishedAt.getTime() - startedAt.getTime(),
        processed_count: o.processed,
        error_code: o.errorCode,
      })),
    );
    if (error) console.error(`runJob(${jobName}): falha ao registrar organizações`, error.message);
  }
  const status = failed === 0 ? "SUCCESS" : failed === outcomes.length ? "FAILED" : "PARTIAL";
  await finish(status, processed, failed ? "ORGANIZATION_FAILED" : null);
  return { alreadyRunning: false, correlationId, value };
}
