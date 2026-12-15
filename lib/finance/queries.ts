import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";

// Fase 7 (Financeiro, migrations 20261207100000-100200). Tipagem local
// mínima — mesmo padrão de lib/contracts/queries.ts — porque as tabelas
// ainda não existem em types/database.ts (regen pendente).
export type FinancialAccountType = "BANK" | "CASH" | "DIGITAL_WALLET" | "RESERVE";
export type FinancialCategoryKind = "REVENUE" | "EXPENSE";
export type FinancialCategoryDreGroup = "GROSS_REVENUE" | "DEDUCTION" | "DIRECT_COST" | "OPERATING_EXPENSE" | "NON_OPERATING";
export type ReceivableStatus = "PENDING" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
export type PayableStatus = "PENDING" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";

export interface FinancialAccount {
  id: string;
  organization_id: string;
  name: string;
  type: FinancialAccountType;
  initial_balance: string;
  opening_balance?: string | null;
  opening_date?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FinancialCategory {
  id: string;
  organization_id: string;
  name: string;
  kind: FinancialCategoryKind;
  dre_group: FinancialCategoryDreGroup;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CostCenter {
  id: string;
  organization_id: string;
  name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Receivable {
  id: string;
  organization_id: string;
  client_id: string | null;
  contract_id: string | null;
  category_id: string | null;
  description: string;
  competence_date: string;
  due_date: string;
  amount: string;
  status: ReceivableStatus;
  created_at: string;
  updated_at: string;
}

export interface ReceivablePayment {
  id: string;
  organization_id: string;
  receivable_id: string;
  financial_account_id: string;
  amount: string;
  paid_at: string;
  note: string | null;
  created_at: string;
}

export interface Payable {
  id: string;
  organization_id: string;
  supplier_name: string | null;
  client_id: string | null;
  category_id: string | null;
  cost_center_id: string | null;
  recurring_expense_template_id: string | null;
  description: string;
  competence_date: string;
  due_date: string;
  amount: string;
  status: PayableStatus;
  created_at: string;
  updated_at: string;
}

export interface PayablePayment {
  id: string;
  organization_id: string;
  payable_id: string;
  financial_account_id: string;
  amount: string;
  paid_at: string;
  note: string | null;
  created_at: string;
}

export interface RecurringExpenseTemplate {
  id: string;
  organization_id: string;
  supplier_name: string | null;
  kind?: "EXPENSE" | "REVENUE";
  description?: string | null;
  client_id?: string | null;
  category_id: string | null;
  cost_center_id: string | null;
  amount: string;
  due_day: number;
  starts_at: string;
  ends_at: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

// Client Supabase genérico (não gerado em types/database.ts ainda) e sem
// tipagem forte por tabela — diferente do padrão mais estrito de
// lib/contracts: o módulo financeiro tem muitas tabelas simples
// (contas/categorias/centros de custo) com o mesmo formato de consulta,
// declarar uma interface por tabela aqui seria repetição pura sem ganho
// de segurança adicional (CLAUDE.md §17). Nunca usa `any` (CLAUDE.md
// §10): os dados retornados são `unknown`, convertidos explicitamente
// para os tipos acima em cada função. As mutações (lib/finance/
// mutations.ts), que de fato escrevem, continuam tipadas por operação.
interface FinanceQueryBuilder
  extends PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> {
  eq(column: string, value: unknown): FinanceQueryBuilder;
  in(column: string, values: unknown[]): FinanceQueryBuilder;
  order(column: string, opts: { ascending: boolean }): FinanceQueryBuilder;
  maybeSingle(): PromiseLike<{ data: unknown | null; error: { message: string } | null }>;
}

interface FinanceClient {
  from(table: string): { select(columns: string): FinanceQueryBuilder };
}

async function genericClient(): Promise<FinanceClient> {
  return (await createSupabaseClient()) as unknown as FinanceClient;
}

export async function listFinancialAccounts(options: { activeOnly?: boolean } = {}): Promise<FinancialAccount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  let query = supabase.from("financial_accounts").select("*").eq("organization_id", organizationId);
  if (options.activeOnly) query = query.eq("active", true);
  const { data, error } = await query.order("name", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contas financeiras.", error);
  return (data ?? []) as unknown as FinancialAccount[];
}

export async function listFinancialCategories(
  options: { activeOnly?: boolean; kind?: FinancialCategoryKind } = {},
): Promise<FinancialCategory[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  let query = supabase.from("financial_categories").select("*").eq("organization_id", organizationId);
  if (options.activeOnly) query = query.eq("active", true);
  if (options.kind) query = query.eq("kind", options.kind);
  const { data, error } = await query.order("name", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar categorias financeiras.", error);
  return (data ?? []) as unknown as FinancialCategory[];
}

export async function listCostCenters(options: { activeOnly?: boolean } = {}): Promise<CostCenter[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  let query = supabase.from("cost_centers").select("*").eq("organization_id", organizationId);
  if (options.activeOnly) query = query.eq("active", true);
  const { data, error } = await query.order("name", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar centros de custo.", error);
  return (data ?? []) as unknown as CostCenter[];
}

export async function listRecurringExpenseTemplates(
  options: { activeOnly?: boolean } = {},
): Promise<RecurringExpenseTemplate[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  let query = supabase.from("recurring_expense_templates").select("*").eq("organization_id", organizationId);
  if (options.activeOnly) query = query.eq("active", true);
  const { data, error } = await query.order("supplier_name", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar despesas recorrentes.", error);
  return (data ?? []) as unknown as RecurringExpenseTemplate[];
}

export interface ReceivableWithClient extends Receivable {
  client: { id: string; trade_name: string } | null;
  paidAmount: number;
}

async function attachPaidAmounts<T extends { id: string }>(
  rows: T[],
  table: "receivable_payments" | "payable_payments",
  fkColumn: "receivable_id" | "payable_id",
  organizationId: string,
  supabase: FinanceClient,
): Promise<Map<string, number>> {
  if (rows.length === 0) return new Map();
  const { data: payments, error } = await supabase
    .from(table)
    .select(`${fkColumn}, amount, reversed_at`)
    .eq("organization_id", organizationId)
    .in(fkColumn, rows.map((r) => r.id));
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar pagamentos.", error);
  const totals = new Map<string, number>();
  for (const payment of (payments ?? []) as unknown as Array<Record<string, unknown>>) {
    // Pagamento estornado (reverse_receivable_payment/reverse_payable_payment,
    // migration 20261209140000) nunca entra no total pago — a linha
    // original é preservada para auditoria (CLAUDE.md §6), mas deixa de
    // contar para o saldo/status da conta.
    if (payment.reversed_at) continue;
    const key = payment[fkColumn] as string;
    totals.set(key, (totals.get(key) ?? 0) + Number(payment.amount));
  }
  return totals;
}

export async function listReceivables(
  options: { clientId?: string; status?: ReceivableStatus } = {},
): Promise<ReceivableWithClient[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();

  let query = supabase.from("receivables").select("*").eq("organization_id", organizationId);
  if (options.clientId) query = query.eq("client_id", options.clientId);
  if (options.status) query = query.eq("status", options.status);
  const { data: receivables, error } = await query.order("due_date", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contas a receber.", error);
  const rows = (receivables ?? []) as unknown as Receivable[];
  if (rows.length === 0) return [];

  const clientIds = [...new Set(rows.map((r) => r.client_id).filter((id): id is string => !!id))];
  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name")
    .eq("organization_id", organizationId)
    .in("id", clientIds);
  if (clientsError) throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", clientsError);

  const paidTotals = await attachPaidAmounts(rows, "receivable_payments", "receivable_id", organizationId, supabase);

  return rows.map((r) => ({
    ...r,
    client: (clients as unknown as Array<{ id: string; trade_name: string }> ?? []).find((c) => c.id === r.client_id) ?? null,
    paidAmount: paidTotals.get(r.id) ?? 0,
  }));
}

export interface PayableWithPaidAmount extends Payable {
  paidAmount: number;
}

export async function listPayables(
  options: { status?: PayableStatus; clientId?: string } = {},
): Promise<PayableWithPaidAmount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();

  let query = supabase.from("payables").select("*").eq("organization_id", organizationId);
  if (options.status) query = query.eq("status", options.status);
  if (options.clientId) query = query.eq("client_id", options.clientId);
  const { data, error } = await query.order("due_date", { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contas a pagar.", error);
  const rows = (data ?? []) as unknown as Payable[];
  if (rows.length === 0) return [];

  const paidTotals = await attachPaidAmounts(rows, "payable_payments", "payable_id", organizationId, supabase);
  return rows.map((p) => ({ ...p, paidAmount: paidTotals.get(p.id) ?? 0 }));
}

export async function getReceivableById(receivableId: string): Promise<ReceivableWithClient> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  const { data, error } = await supabase
    .from("receivables")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", receivableId)
    .maybeSingle();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar conta a receber.", error);
  if (!data) throw new AppError("NOT_FOUND", "Conta a receber não encontrada.");
  const row = data as unknown as Receivable;
  const paidTotals = await attachPaidAmounts([row], "receivable_payments", "receivable_id", organizationId, supabase);
  return { ...row, client: null, paidAmount: paidTotals.get(row.id) ?? 0 };
}

export async function getPayableById(payableId: string): Promise<PayableWithPaidAmount> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  const { data, error } = await supabase
    .from("payables")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", payableId)
    .maybeSingle();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar conta a pagar.", error);
  if (!data) throw new AppError("NOT_FOUND", "Conta a pagar não encontrada.");
  const row = data as unknown as Payable;
  const paidTotals = await attachPaidAmounts([row], "payable_payments", "payable_id", organizationId, supabase);
  return { ...row, paidAmount: paidTotals.get(row.id) ?? 0 };
}

export interface PaymentEntry {
  id: string;
  amount: string;
  paid_at: string;
  note: string | null;
  reversed_at: string | null;
}

// Pagamentos individuais de uma conta, incluindo os já estornados (a
// linha nunca é apagada — CLAUDE.md §6) — usado pela UI para oferecer
// "Estornar" em cada pagamento ainda não estornado (Etapa 4 do pedido
// do proprietário).
export async function listReceivablePayments(receivableId: string): Promise<PaymentEntry[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  const { data, error } = await supabase
    .from("receivable_payments")
    .select("id, amount, paid_at, note, reversed_at")
    .eq("organization_id", organizationId)
    .eq("receivable_id", receivableId)
    .order("paid_at", { ascending: false });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar os recebimentos.", error);
  return (data ?? []) as unknown as PaymentEntry[];
}

export async function listPayablePayments(payableId: string): Promise<PaymentEntry[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();
  const { data, error } = await supabase
    .from("payable_payments")
    .select("id, amount, paid_at, note, reversed_at")
    .eq("organization_id", organizationId)
    .eq("payable_id", payableId)
    .order("paid_at", { ascending: false });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar os pagamentos.", error);
  return (data ?? []) as unknown as PaymentEntry[];
}
