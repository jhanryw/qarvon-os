"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { AppError } from "@/lib/errors";
import { MAX_FILE_CHARS, MAX_ROWS, parseCsv } from "@/lib/finance/import/csv";
import { validateImport, type ImportKind, type Lookups, type RowResult, type Validation } from "@/lib/finance/import/validate";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts
type Db = any;

const fixMap = z.record(z.string().max(300), z.string().uuid()).optional();
const requestSchema = z.object({
  kind: z.enum(["ENTRIES", "OLD_TITLES", "LTV", "OPENING_BALANCES"]),
  fileName: z.string().trim().min(1).max(200),
  content: z.string().min(1, "Arquivo vazio.").max(MAX_FILE_CHARS, "Arquivo acima do limite de 500 KB."),
  mapping: z.record(z.string(), z.string()),
  fixes: z.object({ category: fixMap, client: fixMap, account: fixMap }),
  includeDuplicates: z.array(z.number().int()).max(MAX_ROWS),
});
export type ImportRequest = z.infer<typeof requestSchema>;

type Failure = { status: "error"; message: string };
export type PreviewResult =
  | Failure
  | {
      status: "success";
      rows: Array<Omit<RowResult, "payload">>;
      unknown: Validation["unknown"];
      options: Record<"category" | "client" | "account", Array<{ id: string; name: string }>>;
      alreadyImported: boolean;
    };

function fail(error: unknown): Failure {
  if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
  if (error instanceof AppError) return { status: "error", message: error.message };
  console.error("importação financeira: erro inesperado", error);
  return { status: "error", message: "Não foi possível processar o arquivo." };
}

async function lookups(kind: ImportKind): Promise<Lookups> {
  const { organizationId, organization } = await getTenantContext();
  const db = (await createClient()) as Db;
  const select = async <T>(table: string, columns: string): Promise<T[]> => {
    const { data, error, count } = await db.from(table).select(columns, { count: "exact" }).eq("organization_id", organizationId);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar os cadastros.", error);
    assertRowsNotTruncated((data ?? []) as T[], count, "Cadastros para importação");
    return (data ?? []) as T[];
  };
  type Title = { description: string; amount: string; due_date: string; status: string };
  const titles = kind === "ENTRIES" || kind === "OLD_TITLES";
  const [categories, clients, accounts, receivables, payables, contracts, ltv] = await Promise.all([
    select<Lookups["categories"][number]>("financial_categories", "id, name, kind, active"),
    select<{ id: string; trade_name: string; is_internal: boolean }>("clients", "id, trade_name, is_internal"),
    select<{ id: string; name: string; active: boolean; opening_date: string | null }>("financial_accounts", "id, name, active, opening_date"),
    titles ? select<Title>("receivables", "description, amount, due_date, status") : Promise.resolve([] as Title[]),
    titles ? select<Title>("payables", "description, amount, due_date, status") : Promise.resolve([] as Title[]),
    select<{ client_id: string; status: string; billing_type: string; starts_at: string | null; ends_at: string | null }>(
      "contracts", "client_id, status, billing_type, starts_at, ends_at"),
    select<{ client_id: string; historical_amount: string; cutoff_date: string; reverted_at: string | null }>(
      "client_ltv_records", "client_id, historical_amount, cutoff_date, reverted_at"),
  ]);
  const toTitle = (type: "REVENUE" | "EXPENSE") => (t: Title) => ({
    type, amount: Number(t.amount), dueDate: t.due_date, description: t.description,
  });
  return {
    today: dateInTimezone(organization.timezone),
    categories,
    clients: clients.map((c) => ({ id: c.id, name: c.trade_name, internal: c.is_internal })),
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, active: a.active, hasOpening: !!a.opening_date })),
    titles: [
      ...receivables.filter((t) => t.status !== "CANCELLED").map(toTitle("REVENUE")),
      ...payables.filter((t) => t.status !== "CANCELLED").map(toTitle("EXPENSE")),
    ],
    contracts: contracts
      .filter((c) => c.status === "ACTIVE" && c.billing_type === "RECURRING")
      .map((c) => ({ clientId: c.client_id, starts_at: c.starts_at, ends_at: c.ends_at })),
    ltv: ltv.filter((l) => !l.reverted_at).map((l) => ({ clientId: l.client_id, amount: Number(l.historical_amount), cutoff: l.cutoff_date })),
  };
}

async function evaluate(input: unknown) {
  await requirePermission("finance");
  const request = requestSchema.parse(input);
  let table;
  try {
    table = parseCsv(request.content);
  } catch (error) {
    throw new AppError("VALIDATION_ERROR", (error as Error).message);
  }
  if (!table.rows.length) throw new AppError("VALIDATION_ERROR", "O arquivo não tem linhas de dados.");
  if (table.rows.length > MAX_ROWS) throw new AppError("VALIDATION_ERROR", `Limite de ${MAX_ROWS} linhas por arquivo.`);
  const data = await lookups(request.kind);
  const validation = validateImport(request.kind, table, request.mapping, data, request.fixes);
  const hash = createHash("sha256").update(request.content.replace(/\r\n/g, "\n")).digest("hex");
  return { request, data, validation, hash };
}

async function wasImported(kind: ImportKind, hash: string): Promise<boolean> {
  const { organizationId } = await getTenantContext();
  const db = (await createClient()) as Db;
  const { data, error } = await db.from("import_batches").select("id")
    .eq("organization_id", organizationId).eq("kind", kind).eq("file_hash", hash).eq("status", "APPLIED");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar lotes.", error);
  return data.length > 0;
}

export async function previewImportAction(input: unknown): Promise<PreviewResult> {
  try {
    const { request, data, validation, hash } = await evaluate(input);
    return {
      status: "success",
      rows: validation.rows.map(({ row, status, summary, messages }) => ({ row, status, summary, messages })),
      unknown: validation.unknown,
      options: {
        category: data.categories.filter((c) => c.active).map((c) => ({ id: c.id, name: `${c.name} (${c.kind === "REVENUE" ? "receita" : "despesa"})` })),
        client: data.clients.map((c) => ({ id: c.id, name: c.name })),
        account: data.accounts.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name })),
      },
      alreadyImported: await wasImported(request.kind, hash),
    };
  } catch (error) {
    return fail(error);
  }
}

export async function confirmImportAction(input: unknown): Promise<Failure | { status: "success"; batchId: string; imported: number; skipped: number }> {
  try {
    // revalida no servidor: a pré-visualização do navegador não é confiável
    const { request, validation, hash } = await evaluate(input);
    const included = new Set(request.includeDuplicates);
    const rows = validation.rows
      .filter((r) => r.status === "VALID" || (r.status === "DUPLICATE" && included.has(r.row)))
      .map((r) => ({ ...r.payload!, allow_duplicate: r.status === "DUPLICATE" }));
    if (!rows.length) throw new AppError("VALIDATION_ERROR", "Nenhuma linha válida para importar.");
    const db = (await createClient()) as Db;
    const { data, error } = await db.rpc("import_financial_batch", {
      p_kind: request.kind, p_file_name: request.fileName, p_file_hash: hash, p_rows: rows,
    });
    if (error) {
      if (error.code === "23505") throw new AppError("VALIDATION_ERROR", "Este arquivo já foi importado.");
      const line = error.message?.match(/QARVON_DUPLICATE_ROW (\d+)/)?.[1];
      if (line) throw new AppError("VALIDATION_ERROR", `Linha ${line}: duplicidade surgiu após a validação. Valide de novo.`);
      throw new AppError("DATABASE_ERROR", "O lote não foi importado: nada foi gravado.", error);
    }
    revalidatePath("/financeiro", "layout");
    return { status: "success", batchId: data as string, imported: rows.length, skipped: validation.rows.length - rows.length };
  } catch (error) {
    return fail(error);
  }
}

export async function revertImportAction(batchId: unknown): Promise<Failure | { status: "success"; reverted: number; kept: number }> {
  try {
    await requirePermission("finance");
    const db = (await createClient()) as Db;
    const { data, error } = await db.rpc("revert_import_batch", { p_batch_id: z.string().uuid().parse(batchId) });
    if (error) throw new AppError("DATABASE_ERROR", "Não foi possível reverter o lote.", error);
    revalidatePath("/financeiro", "layout");
    return { status: "success", reverted: data.reverted, kept: data.kept };
  } catch (error) {
    return fail(error);
  }
}
