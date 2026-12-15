// A3 — conferência manual de saldo. O saldo do sistema é calculado no servidor;
// nada é lançado para "corrigir" a divergência.
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getAccountBalances } from "@/lib/finance/metrics";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
const db = async () => (await createClient()) as any;

export const reconciliationSchema = z.object({
  accountId: z.string().uuid("Escolha a conta."),
  informedBalance: z.coerce.number().multipleOf(0.01, "Use no máximo 2 casas decimais.").min(-999_999_999_999).max(999_999_999_999),
  note: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(500).nullable().optional()),
});

export interface Reconciliation {
  id: string;
  accountId: string;
  asOf: string;
  systemBalance: number;
  informedBalance: number;
  difference: number;
  note: string | null;
  createdAt: string;
}

export async function recordReconciliation(input: unknown): Promise<Reconciliation> {
  const v = reconciliationSchema.parse(input);
  const { organizationId, organization } = await getTenantContext();
  const asOf = dateInTimezone(organization.timezone);
  const system = (await getAccountBalances(asOf, { accountIds: [v.accountId] })).get(v.accountId);
  if (system === undefined) throw new AppError("NOT_FOUND", "Conta financeira não encontrada.");
  const { data, error } = await (await db())
    .from("account_reconciliations")
    .insert({ organization_id: organizationId, account_id: v.accountId, as_of: asOf, system_balance: system, informed_balance: v.informedBalance, note: v.note ?? null })
    .select("id, account_id, as_of, system_balance, informed_balance, difference, note, created_at")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao registrar a conferência.", error);
  return toReconciliation(data);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toReconciliation(r: any): Reconciliation {
  return {
    id: r.id, accountId: r.account_id, asOf: r.as_of, systemBalance: Number(r.system_balance),
    informedBalance: Number(r.informed_balance), difference: Number(r.difference), note: r.note, createdAt: r.created_at,
  };
}

export async function listReconciliations(limit = 30): Promise<Reconciliation[]> {
  const { organizationId } = await getTenantContext();
  const { data, error } = await (await db())
    .from("account_reconciliations")
    .select("id, account_id, as_of, system_balance, informed_balance, difference, note, created_at")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar conferências.", error);
  return (data ?? []).map(toReconciliation);
}
