"use server";

import { requirePermission } from "@/lib/auth/require-permission";
import { z } from "zod";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { AppError } from "@/lib/errors";
import { dispatchFirstPaymentConversion } from "@/lib/integrations/meta/dispatch";
import { registerReceivablePaymentSchema } from "@/lib/finance/schemas";
import {
  createFinancialAccount,
  createFinancialCategory,
  createCostCenter,
  createReceivable,
  registerReceivablePayment,
  cancelReceivable,
  reverseReceivablePayment,
  createPayable,
  registerPayablePayment,
  cancelPayable,
  reversePayablePayment,
  createRecurringExpenseTemplate,
  setRecurringExpenseTemplateActive,
  setFinancialAccountActive,
  setFinancialCategoryActive,
  setCostCenterActive,
  generateReceivablesFromActiveContracts,
  generatePayablesFromRecurringExpenses,
} from "@/lib/finance/mutations";
import {
  listContractServiceAllocations,
  saveContractServiceAllocations,
  type ContractServiceAllocation,
} from "@/lib/finance/allocations";
import {
  listFinancialAccounts,
  listFinancialCategories,
  listCostCenters,
  listReceivables,
  listPayables,
  listRecurringExpenseTemplates,
  listReceivablePayments,
  listPayablePayments,
  type FinancialAccount,
  type FinancialCategory,
  type CostCenter,
  type ReceivableWithClient,
  type PayableWithPaidAmount,
  type RecurringExpenseTemplate,
  type ReceivableStatus,
  type PayableStatus,
  type PaymentEntry,
} from "@/lib/finance/queries";
import {
  getReceivedRevenue,
  getPaidExpenses,
  getCompetenceRevenue,
  getCompetenceExpenses,
  getProjectedReceivables,
  getContractedFutureRevenue,
  getOverdueReceivables,
  getOverduePayables,
  getCashBalance,
  getDre,
  getMrr,
  getClientProfitability,
  type PeriodRange,
  type DreResult,
  type ClientProfitability,
} from "@/lib/finance/metrics";

export interface FinanceActionResult {
  status: "success" | "error";
  message?: string;
}

function friendlyMessage(error: AppError): string {
  if (error.code === "VALIDATION_ERROR" || error.code === "NOT_FOUND") return error.message;
  if (error.code === "PAYMENT_EXCEEDS_AMOUNT") return "O valor pago excederia o total da conta.";
  if (error.code === "RECEIVABLE_CANCELLED") return "Esta conta a receber foi cancelada.";
  if (error.code === "PAYABLE_CANCELLED") return "Esta conta a pagar foi cancelada.";
  if (error.code === "PAYMENT_ALREADY_REVERSED") return "Este pagamento já foi estornado.";
  return "Não foi possível concluir a operação. Tente novamente.";
}

function wrapError(error: unknown, fallback: string, context: string): FinanceActionResult {
  if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
  if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
  console.error(`${context}: erro inesperado`, error);
  return { status: "error", message: fallback };
}

// --- Cadastros ---

export interface ListFinancialAccountsResult extends FinanceActionResult {
  accounts?: FinancialAccount[];
}
export async function listFinancialAccountsAction(activeOnly = false): Promise<ListFinancialAccountsResult> {
  try {
    await requirePermission("finance");
    return { status: "success", accounts: await listFinancialAccounts({ activeOnly }) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar as contas financeiras.", "listFinancialAccountsAction");
  }
}

export interface CreateFinancialAccountResult extends FinanceActionResult {
  account?: FinancialAccount;
}
export async function createFinancialAccountAction(input: unknown): Promise<CreateFinancialAccountResult> {
  try {
    await requirePermission("finance");
    return { status: "success", account: await createFinancialAccount(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar a conta financeira.", "createFinancialAccountAction");
  }
}

export async function setFinancialAccountActiveAction(input: unknown): Promise<CreateFinancialAccountResult> {
  try {
    await requirePermission("finance");
    return { status: "success", account: await setFinancialAccountActive(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível atualizar a conta financeira.", "setFinancialAccountActiveAction");
  }
}

export interface ListFinancialCategoriesResult extends FinanceActionResult {
  categories?: FinancialCategory[];
}
export async function listFinancialCategoriesAction(
  options: { activeOnly?: boolean; kind?: FinancialCategory["kind"] } = {},
): Promise<ListFinancialCategoriesResult> {
  try {
    await requirePermission("finance");
    return { status: "success", categories: await listFinancialCategories(options) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar as categorias financeiras.", "listFinancialCategoriesAction");
  }
}

export interface CreateFinancialCategoryResult extends FinanceActionResult {
  category?: FinancialCategory;
}
export async function createFinancialCategoryAction(input: unknown): Promise<CreateFinancialCategoryResult> {
  try {
    await requirePermission("finance");
    return { status: "success", category: await createFinancialCategory(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar a categoria financeira.", "createFinancialCategoryAction");
  }
}

export async function setFinancialCategoryActiveAction(input: unknown): Promise<CreateFinancialCategoryResult> {
  try {
    await requirePermission("finance");
    return { status: "success", category: await setFinancialCategoryActive(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível atualizar a categoria financeira.", "setFinancialCategoryActiveAction");
  }
}

export interface ListCostCentersResult extends FinanceActionResult {
  costCenters?: CostCenter[];
}
export async function listCostCentersAction(activeOnly = false): Promise<ListCostCentersResult> {
  try {
    await requirePermission("finance");
    return { status: "success", costCenters: await listCostCenters({ activeOnly }) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar os centros de custo.", "listCostCentersAction");
  }
}

export interface CreateCostCenterResult extends FinanceActionResult {
  costCenter?: CostCenter;
}
export async function createCostCenterAction(input: unknown): Promise<CreateCostCenterResult> {
  try {
    await requirePermission("finance");
    return { status: "success", costCenter: await createCostCenter(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar o centro de custo.", "createCostCenterAction");
  }
}

export async function setCostCenterActiveAction(input: unknown): Promise<CreateCostCenterResult> {
  try {
    await requirePermission("finance");
    return { status: "success", costCenter: await setCostCenterActive(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível atualizar o centro de custo.", "setCostCenterActiveAction");
  }
}

// --- Contas a receber ---

export interface ListReceivablesResult extends FinanceActionResult {
  receivables?: ReceivableWithClient[];
}
export async function listReceivablesAction(
  options: { clientId?: string; status?: ReceivableStatus } = {},
): Promise<ListReceivablesResult> {
  try {
    await requirePermission("finance");
    return { status: "success", receivables: await listReceivables(options) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar as contas a receber.", "listReceivablesAction");
  }
}

export interface MutateReceivableResult extends FinanceActionResult {
  receivable?: ReceivableWithClient | Awaited<ReturnType<typeof createReceivable>>;
}
export async function createReceivableAction(input: unknown): Promise<MutateReceivableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", receivable: await createReceivable(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar a conta a receber.", "createReceivableAction");
  }
}
export async function registerReceivablePaymentAction(input: unknown): Promise<MutateReceivableResult> {
  try {
    await requirePermission("finance");
    const receivable = await registerReceivablePayment(input);
    // Meta: primeiro pagamento confirmado (modo FIRST_PAYMENT). Nunca falha o recebimento.
    try {
      const { organizationId } = await getTenantContext();
      const parsed = registerReceivablePaymentSchema.parse(input);
      if (receivable.client_id) {
        await dispatchFirstPaymentConversion({ organizationId, clientId: receivable.client_id, amount: parsed.amount, paidAt: new Date(`${parsed.paidAt.slice(0, 10)}T12:00:00-03:00`).toISOString() });
      }
    } catch (dispatchError) {
      console.error("registerReceivablePaymentAction: dispatch Meta falhou", dispatchError);
    }
    return { status: "success", receivable };
  } catch (error) {
    return wrapError(error, "Não foi possível registrar o recebimento.", "registerReceivablePaymentAction");
  }
}
export async function cancelReceivableAction(input: unknown): Promise<MutateReceivableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", receivable: await cancelReceivable(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível cancelar a conta a receber.", "cancelReceivableAction");
  }
}
export async function reverseReceivablePaymentAction(input: unknown): Promise<MutateReceivableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", receivable: await reverseReceivablePayment(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível estornar o recebimento.", "reverseReceivablePaymentAction");
  }
}
export interface ListPaymentsResult extends FinanceActionResult {
  payments?: PaymentEntry[];
}
export async function listReceivablePaymentsAction(receivableId: string): Promise<ListPaymentsResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payments: await listReceivablePayments(receivableId) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar os recebimentos.", "listReceivablePaymentsAction");
  }
}

// --- Contas a pagar ---

export interface ListPayablesResult extends FinanceActionResult {
  payables?: PayableWithPaidAmount[];
}
export async function listPayablesAction(options: { status?: PayableStatus } = {}): Promise<ListPayablesResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payables: await listPayables(options) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar as contas a pagar.", "listPayablesAction");
  }
}

export interface MutatePayableResult extends FinanceActionResult {
  payable?: Awaited<ReturnType<typeof createPayable>>;
}
export async function createPayableAction(input: unknown): Promise<MutatePayableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payable: await createPayable(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar a conta a pagar.", "createPayableAction");
  }
}
export async function registerPayablePaymentAction(input: unknown): Promise<MutatePayableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payable: await registerPayablePayment(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível registrar o pagamento.", "registerPayablePaymentAction");
  }
}
export async function cancelPayableAction(input: unknown): Promise<MutatePayableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payable: await cancelPayable(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível cancelar a conta a pagar.", "cancelPayableAction");
  }
}
export async function reversePayablePaymentAction(input: unknown): Promise<MutatePayableResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payable: await reversePayablePayment(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível estornar o pagamento.", "reversePayablePaymentAction");
  }
}
export async function listPayablePaymentsAction(payableId: string): Promise<ListPaymentsResult> {
  try {
    await requirePermission("finance");
    return { status: "success", payments: await listPayablePayments(payableId) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar os pagamentos.", "listPayablePaymentsAction");
  }
}

// --- Recorrências e geração idempotente ---

export interface ListRecurringExpenseTemplatesResult extends FinanceActionResult {
  templates?: RecurringExpenseTemplate[];
}
export async function listRecurringExpenseTemplatesAction(
  activeOnly = false,
): Promise<ListRecurringExpenseTemplatesResult> {
  try {
    await requirePermission("finance");
    return { status: "success", templates: await listRecurringExpenseTemplates({ activeOnly }) };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar as despesas recorrentes.", "listRecurringExpenseTemplatesAction");
  }
}

export interface MutateRecurringTemplateResult extends FinanceActionResult {
  template?: RecurringExpenseTemplate;
}
export async function createRecurringExpenseTemplateAction(input: unknown): Promise<MutateRecurringTemplateResult> {
  try {
    await requirePermission("finance");
    return { status: "success", template: await createRecurringExpenseTemplate(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível criar a despesa recorrente.", "createRecurringExpenseTemplateAction");
  }
}
// Interromper/reativar a recorrência — generatePayablesForOrganization
// já filtra "active = true"; desativar aqui é suficiente para parar
// novas gerações sem apagar o template nem as contas já geradas.
export async function setRecurringExpenseTemplateActiveAction(
  input: unknown,
): Promise<MutateRecurringTemplateResult> {
  try {
    await requirePermission("finance");
    return { status: "success", template: await setRecurringExpenseTemplateActive(input) };
  } catch (error) {
    return wrapError(error, "Não foi possível atualizar a despesa recorrente.", "setRecurringExpenseTemplateActiveAction");
  }
}

export interface GenerateResult extends FinanceActionResult {
  revenueCreated?: number;
  created?: number;
}
export async function generateReceivablesFromActiveContractsAction(): Promise<GenerateResult> {
  try {
    await requirePermission("finance");
    const result = await generateReceivablesFromActiveContracts();
    return { status: "success", created: result.created };
  } catch (error) {
    return wrapError(error, "Não foi possível gerar as contas a receber dos contratos.", "generateReceivablesFromActiveContractsAction");
  }
}
export async function generatePayablesFromRecurringExpensesAction(): Promise<GenerateResult> {
  try {
    await requirePermission("finance");
    const result = await generatePayablesFromRecurringExpenses();
    return { status: "success", created: result.created, revenueCreated: result.revenueCreated };
  } catch (error) {
    return wrapError(error, "Não foi possível gerar as contas a pagar recorrentes.", "generatePayablesFromRecurringExpensesAction");
  }
}

// --- Dashboard ---

export interface FinanceDashboardResult extends FinanceActionResult {
  data?: {
    receivedRevenue: number;
    paidExpenses: number;
    competenceRevenue: number;
    competenceExpenses: number;
    projectedReceivables: number;
    contractedFutureRevenue: number;
    overdueReceivables: number;
    overduePayables: number;
    cashBalance: number;
    dre: DreResult;
    mrr: number;
    arr: number;
    clientProfitability: ClientProfitability[];
  };
}

export async function getFinanceDashboardAction(period: PeriodRange): Promise<FinanceDashboardResult> {
  try {
    await requirePermission("finance");
    const { organization } = await getTenantContext();
    const today = dateInTimezone(organization.timezone);
    const [
      receivedRevenue,
      paidExpenses,
      competenceRevenue,
      competenceExpenses,
      projectedReceivables,
      contractedFutureRevenue,
      overdueReceivables,
      overduePayables,
      cashBalance,
      dre,
      mrr,
      clientProfitability,
    ] = await Promise.all([
      getReceivedRevenue(period),
      getPaidExpenses(period),
      getCompetenceRevenue(period),
      getCompetenceExpenses(period),
      getProjectedReceivables(period),
      getContractedFutureRevenue(period),
      getOverdueReceivables(today),
      getOverduePayables(today),
      getCashBalance(today),
      getDre(period),
      getMrr(),
      getClientProfitability(period),
    ]);
    return {
      status: "success",
      data: {
        receivedRevenue,
        paidExpenses,
        competenceRevenue,
        competenceExpenses,
        projectedReceivables,
        contractedFutureRevenue,
        overdueReceivables,
        overduePayables,
        cashBalance,
        dre,
        mrr,
        // ARR = MRR × 12, calculado aqui em vez de getArr() (que faria
        // getMrr() de novo — auditoria de performance fase 2).
        arr: mrr * 12,
        clientProfitability,
      },
    };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar o dashboard financeiro.", "getFinanceDashboardAction");
  }
}

// --- Rateio de classificação financeira por contrato (docs/DECISIONS.md #43) ---

export interface ListContractServiceAllocationsResult extends FinanceActionResult {
  allocations?: ContractServiceAllocation[];
}

export async function listContractServiceAllocationsAction(
  contractId: string,
): Promise<ListContractServiceAllocationsResult> {
  try {
    await requirePermission("finance");
    const allocations = await listContractServiceAllocations(contractId);
    return { status: "success", allocations };
  } catch (error) {
    return wrapError(error, "Não foi possível carregar o rateio do contrato.", "listContractServiceAllocationsAction");
  }
}

export async function saveContractServiceAllocationsAction(input: unknown): Promise<FinanceActionResult> {
  try {
    await requirePermission("finance");
    await saveContractServiceAllocations(input);
    return { status: "success" };
  } catch (error) {
    return wrapError(error, "Não foi possível salvar o rateio do contrato.", "saveContractServiceAllocationsAction");
  }
}
