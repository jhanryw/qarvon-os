import { applyDueAmendments, applyDueAmendmentsAllOrganizations } from "@/lib/contracts/amendments";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { supersededContracts } from "@/lib/finance/calculations";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import {
  createFinancialAccountSchema,
  createFinancialCategorySchema,
  createCostCenterSchema,
  createReceivableSchema,
  registerReceivablePaymentSchema,
  cancelReceivableSchema,
  reverseReceivablePaymentSchema,
  createPayableSchema,
  registerPayablePaymentSchema,
  cancelPayableSchema,
  reversePayablePaymentSchema,
  createRecurringExpenseTemplateSchema,
  setRecurringExpenseTemplateActiveSchema,
  setFinancialAccountActiveSchema,
  setFinancialCategoryActiveSchema,
  setCostCenterActiveSchema,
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

// Desativar nunca apaga a conta financeira nem os pagamentos/recebimentos
// já registrados nela (CLAUDE.md §6) — só impede novo uso em seletores de
// cadastros novos (as páginas de listagem continuam exibindo/filtrando
// "activeOnly" conforme já suportado por listFinancialAccounts). Reativar
// (active: true) é o mesmo caminho, sem RPC: UPDATE de uma coluna só.
export async function setFinancialAccountActive(input: unknown): Promise<FinancialAccount> {
  const parsed = setFinancialAccountActiveSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("financial_accounts")
    .update({ active: parsed.active })
    .eq("id", parsed.financialAccountId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao atualizar a conta financeira.", error);
  if (!data) throw new AppError("NOT_FOUND", "Conta financeira não encontrada.");
  return data as FinancialAccount;
}

// Mesma lógica de setFinancialAccountActive — categorias/centros de custo
// já usados em receivables/payables/recurring_expense_templates nunca são
// apagados (FK RESTRICT), só desativados para não aparecerem em novos
// cadastros; histórico com a categoria/centro antigo continua legível.
export async function setFinancialCategoryActive(input: unknown): Promise<FinancialCategory> {
  const parsed = setFinancialCategoryActiveSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("financial_categories")
    .update({ active: parsed.active })
    .eq("id", parsed.financialCategoryId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao atualizar a categoria financeira.", error);
  if (!data) throw new AppError("NOT_FOUND", "Categoria financeira não encontrada.");
  return data as FinancialCategory;
}

export async function setCostCenterActive(input: unknown): Promise<CostCenter> {
  const parsed = setCostCenterActiveSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("cost_centers")
    .update({ active: parsed.active })
    .eq("id", parsed.costCenterId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao atualizar o centro de custo.", error);
  if (!data) throw new AppError("NOT_FOUND", "Centro de custo não encontrado.");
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

// Pagamento parcial: a RPC register_receivable_payment (migration
// 20261209110000) faz o `select ... for update` + validação + insert +
// recálculo de status em uma única transação — corrige uma falha real
// de atomicidade em pagamentos concorrentes para a MESMA conta (duas
// chamadas simultâneas liam o total pago antes de qualquer uma
// commitar, passando a validação individualmente e permitindo
// overpayment; validado com teste de concorrência real em Postgres
// local descartável, ver docs/DECISIONS.md). Nunca calcular o status
// no TypeScript a partir de uma leitura anterior ao insert.
export async function registerReceivablePayment(input: unknown): Promise<Receivable> {
  const parsed = registerReceivablePaymentSchema.parse(input);
  const supabase = await mutationClient();
  const rpcClient = supabase as unknown as {
    rpc(
      fn: "register_receivable_payment",
      args: {
        p_receivable_id: string;
        p_financial_account_id: string;
        p_amount: number;
        p_paid_at: string;
        p_note: string | null;
      },
    ): Promise<{ data: Receivable | null; error: { message: string } | null }>;
  };

  const { data, error } = await rpcClient.rpc("register_receivable_payment", {
    p_receivable_id: parsed.receivableId,
    p_financial_account_id: parsed.financialAccountId,
    p_amount: parsed.amount,
    p_paid_at: parsed.paidAt,
    p_note: parsed.note ?? null,
  });
  if (error) throw mapQarvonError(error, "Falha ao registrar o recebimento.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao registrar o recebimento.");
  return data;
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

// Estorno de um pagamento registrado por engano — nunca apaga a linha
// original (CLAUDE.md §6: pagamentos são auditáveis), só marca
// reversed_at/reversed_by e recalcula o status da conta a partir da
// soma dos pagamentos NÃO estornados (RPC reverse_receivable_payment,
// migration 20261209140000 — mesmo padrão de lock de
// registerReceivablePayment).
export async function reverseReceivablePayment(input: unknown): Promise<Receivable> {
  const parsed = reverseReceivablePaymentSchema.parse(input);
  const supabase = await mutationClient();
  const rpcClient = supabase as unknown as {
    rpc(
      fn: "reverse_receivable_payment",
      args: { p_payment_id: string },
    ): Promise<{ data: Receivable | null; error: { message: string } | null }>;
  };

  const { data, error } = await rpcClient.rpc("reverse_receivable_payment", {
    p_payment_id: parsed.paymentId,
  });
  if (error) throw mapQarvonError(error, "Falha ao estornar o recebimento.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao estornar o recebimento.");
  return data;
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

// Mesmo racional de atomicidade de registerReceivablePayment — RPC
// register_payable_payment (migration 20261209110000).
export async function registerPayablePayment(input: unknown): Promise<Payable> {
  const parsed = registerPayablePaymentSchema.parse(input);
  const supabase = await mutationClient();
  const rpcClient = supabase as unknown as {
    rpc(
      fn: "register_payable_payment",
      args: {
        p_payable_id: string;
        p_financial_account_id: string;
        p_amount: number;
        p_paid_at: string;
        p_note: string | null;
      },
    ): Promise<{ data: Payable | null; error: { message: string } | null }>;
  };

  const { data, error } = await rpcClient.rpc("register_payable_payment", {
    p_payable_id: parsed.payableId,
    p_financial_account_id: parsed.financialAccountId,
    p_amount: parsed.amount,
    p_paid_at: parsed.paidAt,
    p_note: parsed.note ?? null,
  });
  if (error) throw mapQarvonError(error, "Falha ao registrar o pagamento.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao registrar o pagamento.");
  return data;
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

// Mesmo racional de auditoria de reverseReceivablePayment — RPC
// reverse_payable_payment (migration 20261209140000).
export async function reversePayablePayment(input: unknown): Promise<Payable> {
  const parsed = reversePayablePaymentSchema.parse(input);
  const supabase = await mutationClient();
  const rpcClient = supabase as unknown as {
    rpc(
      fn: "reverse_payable_payment",
      args: { p_payment_id: string },
    ): Promise<{ data: Payable | null; error: { message: string } | null }>;
  };

  const { data, error } = await rpcClient.rpc("reverse_payable_payment", {
    p_payment_id: parsed.paymentId,
  });
  if (error) throw mapQarvonError(error, "Falha ao estornar o pagamento.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao estornar o pagamento.");
  return data;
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

// Interromper a recorrência: generatePayablesForOrganization (abaixo)
// já filtra "active = true" ao gerar as contas do mês — desativar aqui
// é suficiente para parar novas gerações sem apagar o template nem as
// contas já geradas (histórico preservado, CLAUDE.md §6). Reativar
// (active: true) retoma a geração normalmente a partir do próximo mês.
export async function setRecurringExpenseTemplateActive(
  input: unknown,
): Promise<RecurringExpenseTemplate> {
  const parsed = setRecurringExpenseTemplateActiveSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await mutationClient();

  const { data, error } = await supabase
    .from("recurring_expense_templates")
    .update({ active: parsed.active })
    .eq("id", parsed.templateId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao atualizar a despesa recorrente.", error);
  if (!data) throw new AppError("NOT_FOUND", "Despesa recorrente não encontrada.");
  return data as RecurringExpenseTemplate;
}

function clampDay(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const safeDay = Math.min(day, lastDay);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

interface ActiveContractForBilling {
  id: string;
  renewed_from_contract_id: string | null;
  status: string;
  billing_type: "ONE_TIME" | "RECURRING";
  monthly_value: string | null;
  total_value: string | null;
  billing_day: number | null;
  starts_at: string | null;
  ends_at: string | null;
  client_id: string;
}

// Gera, de forma idempotente (upsert + ignoreDuplicates sobre o índice
// único contract_id+competence_date), a conta a receber da competência
// atual para cada contrato ACTIVE. Alterações contratuais afetam só
// gerações futuras — nunca regenera ou edita uma competência já gerada
// (CLAUDE.md §6, pedido explícito do usuário: preservar recebimentos
// anteriores). ONE_TIME gera uma única vez (competência = starts_at).
//
// Core separado da sessão (recebe organizationId e o client já
// resolvido) para ser reaproveitado tanto pela action manual (sessão do
// usuário, RLS) quanto pelo job periódico entre organizações (client
// admin, sem sessão — lib/jobs/financial-generation.ts).
export async function generateReceivablesFromActiveContracts(): Promise<{ created: number }> {
  await applyDueAmendments(); // gera a cobrança com o valor vigente
  const { organizationId, organization } = await getTenantContext();
  const supabase = await mutationClient();
  return generateReceivablesForOrganization(organizationId, supabase, organization.timezone);
}

export async function generateReceivablesForOrganization(
  organizationId: string,
  supabase: FinanceMutationClient,
  timezone: string = DEFAULT_TIMEZONE,
): Promise<{ created: number }> {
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
    .select("id, renewed_from_contract_id, status, billing_type, monthly_value, total_value, billing_day, starts_at, ends_at, client_id")
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contratos ativos.", error);

  // Competência = mês corrente no timezone da organização (B08).
  const [year, monthNumber] = dateInTimezone(timezone).split("-").map(Number);
  const month = monthNumber - 1;
  const competenceDate = clampDay(year, month, 1);
  const rows: Array<Record<string, unknown>> = [];

  const superseded = supersededContracts(contracts ?? []);
  for (const contract of contracts ?? []) {
    // Nunca gerar mensalidade fora da vigência contratual, mesmo que o
    // status ainda esteja "ACTIVE" no banco (rescisão/expiração não
    // registrada manualmente a tempo) — pedido explícito do
    // proprietário (Etapa 4: nunca faturar além da vigência real do
    // contrato). starts_at no futuro também nunca gera cobrança
    // antecipada.
    if (contract.billing_type === "RECURRING" && contract.monthly_value) {
      // Comparação por mês-calendário (slice 0,7 = "YYYY-MM"), não por
      // dia exato: um contrato que começa ou termina no MEIO do mês
      // ainda gera a mensalidade inteira daquele mês — mesma convenção
      // de "uma mensalidade por competência" já usada no resto desta
      // função (nunca fração de mês por dia).
      const competenceMonth = competenceDate.slice(0, 7);
      const startsBeforeOrInCompetence = !contract.starts_at || contract.starts_at.slice(0, 7) <= competenceMonth;
      const endsAfterOrInCompetence = !contract.ends_at || contract.ends_at.slice(0, 7) >= competenceMonth;
      if (!startsBeforeOrInCompetence || !endsAfterOrInCompetence) continue;
      const renewedSince = superseded.get(contract.id);
      if (renewedSince !== undefined && renewedSince.slice(0, 7) <= competenceMonth) continue;

      rows.push({
        organization_id: organizationId,
        client_id: contract.client_id,
        contract_id: contract.id,
        description: "Mensalidade contratual",
        competence_date: competenceDate,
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
    .select("id, contract_id, amount");
  if (upsertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao gerar contas a receber dos contratos.", upsertError);
  }

  const insertedReceivables = (inserted ?? []) as unknown as Array<{
    id: string;
    contract_id: string | null;
    amount: string;
  }>;
  await writeReceivableCategorySplits(organizationId, supabase, insertedReceivables);

  return { created: insertedReceivables.length };
}

interface ContractServiceRow {
  id: string;
  contract_id: string;
  client_service_id: string;
  allocated_amount: string;
  financial_category_id: string | null;
}
interface ClientServiceServiceTypeRow {
  id: string;
  service_type_id: string;
}
interface ServiceTypeDefaultCategoryRow {
  id: string;
  default_financial_category_id: string | null;
}

// Classifica cada mensalidade contratual gerada por categoria financeira,
// a partir do rateio salvo em contract_services (allocated_amount +
// financial_category_id, que substitui a categoria padrão do serviço —
// docs/DECISIONS.md #43). Uma única cobrança ao cliente (a receivable)
// nunca é duplicada: o rateio é só uma classificação interna, em
// receivable_category_splits. Sem contract_services com rateio batendo o
// valor da conta, a classificação fica pendente (category_id nulo) —
// nunca omitida da DRE.
async function writeReceivableCategorySplits(
  organizationId: string,
  supabase: FinanceMutationClient,
  insertedReceivables: Array<{ id: string; contract_id: string | null; amount: string }>,
): Promise<void> {
  const contractReceivables = insertedReceivables.filter(
    (r): r is { id: string; contract_id: string; amount: string } => r.contract_id !== null,
  );
  if (contractReceivables.length === 0) return;

  const readClient = supabase as unknown as {
    from(table: string): {
      select(columns: string): {
        eq(column: string, value: string): {
          in(column: string, values: string[]): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
        };
      };
    };
  };

  const contractIds = [...new Set(contractReceivables.map((r) => r.contract_id))];
  const { data: contractServicesData, error: csError } = await readClient
    .from("contract_services")
    .select("id, contract_id, client_service_id, allocated_amount, financial_category_id")
    .eq("organization_id", organizationId)
    .in("contract_id", contractIds);
  if (csError) throw new AppError("DATABASE_ERROR", "Falha ao consultar rateio do contrato.", csError);
  const contractServices = (contractServicesData ?? []) as unknown as ContractServiceRow[];

  const clientServiceIds = [...new Set(contractServices.map((cs) => cs.client_service_id))];
  let clientServices: ClientServiceServiceTypeRow[] = [];
  if (clientServiceIds.length > 0) {
    const { data, error } = await readClient
      .from("client_services")
      .select("id, service_type_id")
      .eq("organization_id", organizationId)
      .in("id", clientServiceIds);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar serviços do contrato.", error);
    clientServices = (data ?? []) as unknown as ClientServiceServiceTypeRow[];
  }
  const serviceTypeIdByClientServiceId = new Map(clientServices.map((cs) => [cs.id, cs.service_type_id]));

  const serviceTypeIds = [...new Set(clientServices.map((cs) => cs.service_type_id))];
  let serviceTypes: ServiceTypeDefaultCategoryRow[] = [];
  if (serviceTypeIds.length > 0) {
    const { data, error } = await readClient
      .from("service_types")
      .select("id, default_financial_category_id")
      .eq("organization_id", organizationId)
      .in("id", serviceTypeIds);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar categoria padrão do serviço.", error);
    serviceTypes = (data ?? []) as unknown as ServiceTypeDefaultCategoryRow[];
  }
  const defaultCategoryByServiceTypeId = new Map(serviceTypes.map((st) => [st.id, st.default_financial_category_id]));

  const servicesByContractId = new Map<string, ContractServiceRow[]>();
  for (const cs of contractServices) {
    const list = servicesByContractId.get(cs.contract_id) ?? [];
    list.push(cs);
    servicesByContractId.set(cs.contract_id, list);
  }

  const TOLERANCE = 0.01;
  const splitRows: Array<Record<string, unknown>> = [];
  for (const receivable of contractReceivables) {
    const services = servicesByContractId.get(receivable.contract_id) ?? [];
    const allocatedTotal = services.reduce((sum, s) => sum + Number(s.allocated_amount), 0);
    const matchesAmount = services.length > 0 && Math.abs(allocatedTotal - Number(receivable.amount)) <= TOLERANCE;

    if (!matchesAmount) {
      // Sem rateio salvo (ou rateio que não bate com o valor da conta):
      // pendência de classificação explícita, não omitida da DRE.
      splitRows.push({
        organization_id: organizationId,
        receivable_id: receivable.id,
        category_id: null,
        amount: receivable.amount,
      });
      continue;
    }

    for (const service of services) {
      const serviceTypeId = serviceTypeIdByClientServiceId.get(service.client_service_id);
      const defaultCategoryId = serviceTypeId ? defaultCategoryByServiceTypeId.get(serviceTypeId) ?? null : null;
      const resolvedCategoryId = service.financial_category_id ?? defaultCategoryId ?? null;
      if (Number(service.allocated_amount) <= 0) continue;
      splitRows.push({
        organization_id: organizationId,
        receivable_id: receivable.id,
        category_id: resolvedCategoryId,
        amount: service.allocated_amount,
      });
    }
  }

  if (splitRows.length === 0) return;
  const { error: splitsError } = await supabase.from("receivable_category_splits").insert(splitRows);
  if (splitsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao classificar a receita contratual gerada.", splitsError);
  }
}

interface RecurringExpenseForBilling {
  id: string;
  kind?: "EXPENSE" | "REVENUE";
  description?: string | null;
  client_id?: string | null;
  supplier_name: string | null;
  category_id: string | null;
  cost_center_id: string | null;
  amount: string;
  due_day: number;
  starts_at: string;
  ends_at: string | null;
}

// Core separado da sessão pelo mesmo motivo de generateReceivablesForOrganization.
export async function generatePayablesFromRecurringExpenses(): Promise<{ created: number; revenueCreated: number }> {
  const { organizationId, organization } = await getTenantContext();
  const supabase = await mutationClient();
  return generatePayablesForOrganization(organizationId, supabase, organization.timezone);
}

export async function generatePayablesForOrganization(
  organizationId: string,
  supabase: FinanceMutationClient,
  timezone: string = DEFAULT_TIMEZONE,
): Promise<{ created: number; revenueCreated: number }> {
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
    .select("id, kind, description, client_id, supplier_name, category_id, cost_center_id, amount, due_day, starts_at, ends_at")
    .eq("organization_id", organizationId)
    .eq("active", true);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar despesas recorrentes.", error);

  // Competência = mês corrente no timezone da organização (B08).
  const [year, monthNumber] = dateInTimezone(timezone).split("-").map(Number);
  const month = monthNumber - 1;
  const competenceDate = clampDay(year, month, 1);

  // Comparação por mês-calendário (slice 0,7 = "YYYY-MM"), não por dia
  // exato: mesma convenção usada em generateReceivablesForOrganization
  // (docs/DECISIONS.md #65) — uma despesa recorrente que começa ou
  // termina no MEIO do mês ainda gera a conta inteira daquele mês. A
  // comparação anterior usava clampDay(year, month, 28) como limite
  // superior do starts_at, o que excluía incorretamente templates
  // começando nos dias 29–31 do mês vigente (meses com 29-31 dias).
  const competenceMonth = competenceDate.slice(0, 7);
  const current = (templates ?? []).filter(
    (t) => t.starts_at.slice(0, 7) <= competenceMonth && (!t.ends_at || t.ends_at.slice(0, 7) >= competenceMonth),
  );
  const common = (t: RecurringExpenseForBilling) => ({
    organization_id: organizationId,
    category_id: t.category_id,
    competence_date: competenceDate,
    due_date: clampDay(year, month, t.due_day),
    amount: t.amount,
  });
  const expenses = current
    .filter((t) => t.kind !== "REVENUE")
    .map((t) => ({
      ...common(t),
      supplier_name: t.supplier_name,
      cost_center_id: t.cost_center_id,
      recurring_expense_template_id: t.id,
      description: t.description ?? "Despesa recorrente",
    }));
  const revenues = current
    .filter((t) => t.kind === "REVENUE")
    .map((t) => ({
      ...common(t),
      client_id: t.client_id ?? null,
      counterparty: t.supplier_name,
      recurring_template_id: t.id,
      description: t.description ?? "Receita recorrente",
    }));

  async function insert(table: "payables" | "receivables", rows: Array<Record<string, unknown>>, onConflict: string) {
    if (rows.length === 0) return 0;
    const { data, error: upsertError } = await supabase
      .from(table)
      .upsert(rows, { onConflict, ignoreDuplicates: true })
      .select("id");
    if (upsertError) {
      throw new AppError("DATABASE_ERROR", "Falha ao gerar lançamentos recorrentes.", upsertError);
    }
    return Array.isArray(data) ? data.length : 0;
  }

  const created = await insert("payables", expenses, "recurring_expense_template_id,competence_date");
  const revenueCreated = await insert("receivables", revenues, "recurring_template_id,competence_date");
  return { created, revenueCreated };
}

export interface FinancialGenerationOrgResult {
  organizationId: string;
  receivablesCreated: number;
  payablesCreated: number;
  error: string | null;
}

// Varredura entre TODAS as organizações, usada exclusivamente pelo job
// periódico (app/api/jobs/financial-generation), que roda sem sessão de
// usuário — mesmo raciocínio de listAllAdAccountsDueForSync
// (lib/meta-marketing/sync.ts): client admin, nunca um organization_id
// recebido na requisição. Cada organização é isolada em seu próprio
// try/catch — a falha de uma nunca impede a geração das demais.
export async function generateFinancialRecordsForAllOrganizations(): Promise<FinancialGenerationOrgResult[]> {
  // valor vigente antes de gerar: aplica aditivos vencidos (idempotente; falha não impede a geração)
  await applyDueAmendmentsAllOrganizations().catch((e) => console.error("aplicação de aditivos antes da geração falhou", e));
  const admin = createAdminClient();
  const { data: organizations, error } = await admin.from("organizations").select("id, timezone");
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar organizações para geração financeira.", error);
  }

  const supabase = admin as unknown as FinanceMutationClient;
  const results: FinancialGenerationOrgResult[] = [];
  for (const org of organizations ?? []) {
    try {
      const receivables = await generateReceivablesForOrganization(org.id, supabase, org.timezone ?? DEFAULT_TIMEZONE);
      const payables = await generatePayablesForOrganization(org.id, supabase, org.timezone ?? DEFAULT_TIMEZONE);
      results.push({
        organizationId: org.id,
        receivablesCreated: receivables.created + payables.revenueCreated,
        payablesCreated: payables.created,
        error: null,
      });
    } catch (orgError) {
      const message = orgError instanceof Error ? orgError.message : "Falha desconhecida.";
      results.push({ organizationId: org.id, receivablesCreated: 0, payablesCreated: 0, error: message });
    }
  }
  return results;
}
