import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import {
  createFinancialAccountSchema,
  createFinancialCategorySchema,
  createCostCenterSchema,
  createReceivableSchema,
  registerReceivablePaymentSchema,
  cancelReceivableSchema,
  createPayableSchema,
  registerPayablePaymentSchema,
  cancelPayableSchema,
  createRecurringExpenseTemplateSchema,
} from "@/lib/finance/schemas";
import { getReceivableById, getPayableById } from "@/lib/finance/queries";
import type {
  FinancialAccount,
  FinancialCategory,
  CostCenter,
  Receivable,
  Payable,
  RecurringExpenseTemplate,
} from "@/lib/finance/queries";

// Mesmo raciocínio de tipagem de lib/finance/queries.ts: client genérico,
// sem `any`, resultado sempre convertido para o tipo esperado por função.
interface MutationBuilder extends PromiseLike<{ data: unknown | null; error: { message: string } | null }> {
  eq(column: string, value: unknown): MutationBuilder;
  select(columns: string): MutationBuilder;
  single(): PromiseLike<{ data: unknown | null; error: { message: string } | null }>;
}
interface FinanceMutationClient {
  from(table: string): {
    insert(payload: Record<string, unknown> | Array<Record<string, unknown>>): MutationBuilder;
    update(payload: Record<string, unknown>): MutationBuilder;
    upsert(
      payload: Record<string, unknown> | Array<Record<string, unknown>>,
      opts: { onConflict: string; ignoreDuplicates: boolean },
    ): MutationBuilder;
  };
}

async function mutationClient(): Promise<FinanceMutationClient> {
  return (await createSupabaseClient()) as unknown as FinanceMutationClient;
}

export async function createFinancialAccount(input: unknown): Promise<FinancialAccount> {
  const parsed = createFinancialAccountSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("financial_accounts")
    .insert({ organization_id: organizationId, name: parsed.name, type: parsed.type, initial_balance: parsed.initialBalance })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar conta financeira.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar conta financeira.");
  return data as FinancialAccount;
}

export async function createFinancialCategory(input: unknown): Promise<FinancialCategory> {
  const parsed = createFinancialCategorySchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("financial_categories")
    .insert({ organization_id: organizationId, name: parsed.name, kind: parsed.kind, dre_group: parsed.dreGroup })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar categoria financeira.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar categoria financeira.");
  return data as FinancialCategory;
}

export async function createCostCenter(input: unknown): Promise<CostCenter> {
  const parsed = createCostCenterSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("cost_centers")
    .insert({ organization_id: organizationId, name: parsed.name })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar centro de custo.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar centro de custo.");
  return data as CostCenter;
}

export async function createReceivable(input: unknown): Promise<Receivable> {
  const parsed = createReceivableSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("receivables")
    .insert({
      organization_id: organizationId,
      client_id: parsed.clientId,
      contract_id: parsed.contractId ?? null,
      category_id: parsed.categoryId ?? null,
      description: parsed.description,
      competence_date: parsed.competenceDate,
      due_date: parsed.dueDate,
      amount: parsed.amount,
    })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar conta a receber.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar conta a receber.");
  return data as Receivable;
}

// Pagamento parcial: status recalculado a partir da soma de todos os
// pagamentos já registrados, nunca sobrescrito diretamente — mesmo
// valor usado pelo dashboard (lib/finance/queries.ts:attachPaidAmounts),
// uma única fonte de verdade (CLAUDE.md §9).
export async function registerReceivablePayment(input: unknown): Promise<Receivable> {
  const parsed = registerReceivablePaymentSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const existing = await getReceivableById(parsed.receivableId);
  if (existing.status === "CANCELLED") {
    throw new AppError("VALIDATION_ERROR", "Esta conta a receber foi cancelada.");
  }
  const totalPaid = existing.paidAmount + parsed.amount;
  if (totalPaid > Number(existing.amount) + 0.01) {
    throw new AppError(
      "VALIDATION_ERROR",
      `O valor pago excederia o total da conta (${existing.amount}). Já pago: ${existing.paidAmount}.`,
    );
  }

  const { error: paymentError } = await supabase.from("receivable_payments").insert({
    organization_id: organizationId,
    receivable_id: parsed.receivableId,
    financial_account_id: parsed.financialAccountId,
    amount: parsed.amount,
    paid_at: parsed.paidAt,
    note: parsed.note ?? null,
  });
  if (paymentError) throw new AppError("DATABASE_ERROR", "Falha ao registrar o recebimento.", paymentError);

  const newStatus = totalPaid >= Number(existing.amount) - 0.01 ? "PAID" : "PARTIALLY_PAID";
  const { data: updated, error: updateError } = await supabase
    .from("receivables")
    .update({ status: newStatus })
    .eq("id", parsed.receivableId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (updateError) throw new AppError("DATABASE_ERROR", "Falha ao atualizar status da conta a receber.", updateError);
  return updated as Receivable;
}

export async function cancelReceivable(input: unknown): Promise<Receivable> {
  const parsed = cancelReceivableSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const existing = await getReceivableById(parsed.receivableId);
  if (existing.paidAmount > 0) {
    throw new AppError("VALIDATION_ERROR", "Não é possível cancelar uma conta que já recebeu pagamento.");
  }

  const { data: updated, error } = await supabase
    .from("receivables")
    .update({ status: "CANCELLED" })
    .eq("id", parsed.receivableId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao cancelar conta a receber.", error);
  return updated as Receivable;
}

export async function createPayable(input: unknown): Promise<Payable> {
  const parsed = createPayableSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("payables")
    .insert({
      organization_id: organizationId,
      supplier_name: parsed.supplierName,
      client_id: parsed.clientId ?? null,
      category_id: parsed.categoryId ?? null,
      cost_center_id: parsed.costCenterId ?? null,
      description: parsed.description,
      competence_date: parsed.competenceDate,
      due_date: parsed.dueDate,
      amount: parsed.amount,
    })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar conta a pagar.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar conta a pagar.");
  return data as Payable;
}

export async function registerPayablePayment(input: unknown): Promise<Payable> {
  const parsed = registerPayablePaymentSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const existing = await getPayableById(parsed.payableId);
  if (existing.status === "CANCELLED") {
    throw new AppError("VALIDATION_ERROR", "Esta conta a pagar foi cancelada.");
  }
  const totalPaid = existing.paidAmount + parsed.amount;
  if (totalPaid > Number(existing.amount) + 0.01) {
    throw new AppError(
      "VALIDATION_ERROR",
      `O valor pago excederia o total da conta (${existing.amount}). Já pago: ${existing.paidAmount}.`,
    );
  }

  const { error: paymentError } = await supabase.from("payable_payments").insert({
    organization_id: organizationId,
    payable_id: parsed.payableId,
    financial_account_id: parsed.financialAccountId,
    amount: parsed.amount,
    paid_at: parsed.paidAt,
    note: parsed.note ?? null,
  });
  if (paymentError) throw new AppError("DATABASE_ERROR", "Falha ao registrar o pagamento.", paymentError);

  const newStatus = totalPaid >= Number(existing.amount) - 0.01 ? "PAID" : "PARTIALLY_PAID";
  const { data: updated, error: updateError } = await supabase
    .from("payables")
    .update({ status: newStatus })
    .eq("id", parsed.payableId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (updateError) throw new AppError("DATABASE_ERROR", "Falha ao atualizar status da conta a pagar.", updateError);
  return updated as Payable;
}

export async function cancelPayable(input: unknown): Promise<Payable> {
  const parsed = cancelPayableSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const existing = await getPayableById(parsed.payableId);
  if (existing.paidAmount > 0) {
    throw new AppError("VALIDATION_ERROR", "Não é possível cancelar uma conta que já teve pagamento.");
  }

  const { data: updated, error } = await supabase
    .from("payables")
    .update({ status: "CANCELLED" })
    .eq("id", parsed.payableId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao cancelar conta a pagar.", error);
  return updated as Payable;
}

export async function createRecurringExpenseTemplate(input: unknown): Promise<RecurringExpenseTemplate> {
  const parsed = createRecurringExpenseTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("recurring_expense_templates")
    .insert({
      organization_id: organizationId,
      supplier_name: parsed.supplierName,
      category_id: parsed.categoryId ?? null,
      cost_center_id: parsed.costCenterId ?? null,
      amount: parsed.amount,
      due_day: parsed.dueDay,
      starts_at: parsed.startsAt,
      ends_at: parsed.endsAt ?? null,
      active: true,
    })
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao criar despesa recorrente.", error);
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar despesa recorrente.");
  return data as RecurringExpenseTemplate;
}

function clampDay(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const safeDay = Math.min(day, lastDay);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

interface ActiveContractForBilling {
  id: string;
  billing_type: "ONE_TIME" | "RECURRING";
  monthly_value: string | null;
  total_value: string | null;
  billing_day: number | null;
  starts_at: string | null;
  client_id: string;
}

// Gera, de forma idempotente (upsert + ignoreDuplicates sobre o índice
// único contract_id+competence_date), a conta a receber da competência
// atual para cada contrato ACTIVE. Alterações contratuais afetam só
// gerações futuras — nunca regenera ou edita uma competência já gerada
// (CLAUDE.md §6, pedido explícito do usuário: preservar recebimentos
// anteriores). ONE_TIME gera uma única vez (competência = starts_at).
export async function generateReceivablesFromActiveContracts(): Promise<{ created: number }> {
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();
  const supabaseRead = supabase as unknown as {
    from(table: "contracts"): {
      select(columns: string): {
        eq(column: string, value: string): { eq(column: string, value: string): Promise<{
          data: ActiveContractForBilling[] | null;
          error: { message: string } | null;
        }> };
      };
    };
  };

  const { data: contracts, error } = await supabaseRead
    .from("contracts")
    .select("id, billing_type, monthly_value, total_value, billing_day, starts_at, client_id")
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contratos ativos.", error);

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const rows: Array<Record<string, unknown>> = [];

  for (const contract of contracts ?? []) {
    if (contract.billing_type === "RECURRING" && contract.monthly_value) {
      rows.push({
        organization_id: organizationId,
        client_id: contract.client_id,
        contract_id: contract.id,
        description: "Mensalidade contratual",
        competence_date: clampDay(year, month, 1),
        due_date: clampDay(year, month, contract.billing_day ?? 5),
        amount: contract.monthly_value,
      });
    } else if (contract.billing_type === "ONE_TIME" && contract.total_value && contract.starts_at) {
      rows.push({
        organization_id: organizationId,
        client_id: contract.client_id,
        contract_id: contract.id,
        description: "Valor único contratual",
        competence_date: contract.starts_at,
        due_date: contract.starts_at,
        amount: contract.total_value,
      });
    }
  }

  if (rows.length === 0) return { created: 0 };

  const { data: inserted, error: upsertError } = await supabase
    .from("receivables")
    .upsert(rows, { onConflict: "contract_id,competence_date", ignoreDuplicates: true })
    .select("id");
  if (upsertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao gerar contas a receber dos contratos.", upsertError);
  }
  return { created: Array.isArray(inserted) ? inserted.length : 0 };
}

interface RecurringExpenseForBilling {
  id: string;
  supplier_name: string;
  category_id: string | null;
  cost_center_id: string | null;
  amount: string;
  due_day: number;
  starts_at: string;
  ends_at: string | null;
}

export async function generatePayablesFromRecurringExpenses(): Promise<{ created: number }> {
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();
  const supabaseRead = supabase as unknown as {
    from(table: "recurring_expense_templates"): {
      select(columns: string): {
        eq(column: string, value: string): { eq(column: string, value: boolean): Promise<{
          data: RecurringExpenseForBilling[] | null;
          error: { message: string } | null;
        }> };
      };
    };
  };

  const { data: templates, error } = await supabaseRead
    .from("recurring_expense_templates")
    .select("id, supplier_name, category_id, cost_center_id, amount, due_day, starts_at, ends_at")
    .eq("organization_id", organizationId)
    .eq("active", true);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar despesas recorrentes.", error);

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const competenceDate = clampDay(year, month, 1);

  const rows = (templates ?? [])
    .filter((t) => t.starts_at <= clampDay(year, month, 28) && (!t.ends_at || t.ends_at >= competenceDate))
    .map((t) => ({
      organization_id: organizationId,
      supplier_name: t.supplier_name,
      category_id: t.category_id,
      cost_center_id: t.cost_center_id,
      recurring_expense_template_id: t.id,
      description: "Despesa recorrente",
      competence_date: competenceDate,
      due_date: clampDay(year, month, t.due_day),
      amount: t.amount,
    }));

  if (rows.length === 0) return { created: 0 };

  const { data: inserted, error: upsertError } = await supabase
    .from("payables")
    .upsert(rows, { onConflict: "recurring_expense_template_id,competence_date", ignoreDuplicates: true })
    .select("id");
  if (upsertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao gerar contas a pagar recorrentes.", upsertError);
  }
  return { created: Array.isArray(inserted) ? inserted.length : 0 };
}
