import { createAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import type { Db } from "@/lib/connect/types";

// service_role: ignora RLS. Todo chamador precisa ter autorizado a empresa e filtrar por company_id.
export const connectDb = (): Db => createAdminClient() as unknown as Db;

type Result<T> = { data: T; error: { code?: string; message: string } | null };

export async function must<T>(query: PromiseLike<Result<T>>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error || data === null || data === undefined) {
    console.error(`[connect:${what}]`, error?.code ?? "sem dados", error?.message ?? "");
    throw new AppError("DATABASE_ERROR", "Não foi possível completar a operação no banco.", error);
  }
  return data as NonNullable<T>;
}

export async function run(query: PromiseLike<{ error: { code?: string; message: string } | null }>, what: string): Promise<void> {
  const { error } = await query;
  if (error) {
    console.error(`[connect:${what}]`, error.code, error.message);
    throw new AppError("DATABASE_ERROR", "Não foi possível completar a operação no banco.", error);
  }
}

/** Lê além do limite de 1000 linhas do PostgREST. A consulta precisa ter ordem estável. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Result<T[] | null>>, max = 200_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const rows = await must(page(from, Math.min(from + 999, max - 1)), "fetchAll");
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export async function audit(db: Db, entry: { organization_id: string; company_id?: string | null; actor_id?: string | null; actor_label?: string; action: string; target?: string; meta?: Record<string, string | number | boolean | null> }) {
  const { error } = await db.from("connect_audit_log").insert(entry);
  if (error) console.error("[connect:audit]", error.code, error.message);
}
