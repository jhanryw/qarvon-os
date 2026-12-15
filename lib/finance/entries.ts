// Lançamentos = visão única sobre receivables + payables. Não há tabela nem
// fórmula paralela: liquidação, estorno e saldo seguem as RPCs existentes.
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { sumMoney, type FlowPayment } from "@/lib/finance/calculations";
import {
  correctPaymentSchema,
  createEntrySchema,
  editRecurrenceSchema,
  ltvRecordSchema,
  openingBalanceSchema,
  recurringEntrySchema,
  removeEntrySchema,
  reversePaymentSchema,
  transferSchema,
  updateCategorySchema,
  updateEntrySchema,
} from "@/lib/finance/entry-schemas";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- colunas fora de types/database.ts
const db = async () => (await createClient()) as any;

export type EntryType = "REVENUE" | "EXPENSE";
export type EntryStatus = "PENDING" | "SCHEDULED" | "OVERDUE" | "PARTIAL" | "PAID" | "CANCELLED";

export interface EntryPayment {
  id: string;
  amount: string;
  paid_at: string;
  reversed_at: string | null;
  financial_account_id: string;
}

export interface Entry {
  id: string;
  type: EntryType;
  description: string;
  categoryId: string | null;
  clientId: string | null;
  clientName: string | null;
  counterparty: string | null;
  costCenterId: string | null;
  paymentMethod: string | null;
  notes: string | null;
  competenceDate: string;
  dueDate: string;
  scheduledFor: string | null;
  amount: number;
  paid: number;
  status: EntryStatus;
  // gerado por contrato/recorrência: valor, competência e cliente não mudam
  generated: boolean;
  source: "CONTRACT" | "RECURRENCE" | "IMPORTED" | "MANUAL";
  payments: EntryPayment[];
}

export interface EntryFilters {
  from?: string;
  to?: string;
  basis?: "due" | "competence";
  type?: EntryType;
  status?: EntryStatus | "OPEN"; // OPEN = qualquer título ainda não quitado
  categoryId?: string;
  accountId?: string;
  clientId?: string; // "none" = sem cliente
}

interface TitleRow {
  id: string;
  description: string;
  category_id: string | null;
  client_id: string | null;
  client: { trade_name: string } | null;
  counterparty?: string | null;
  supplier_name?: string | null;
  cost_center_id?: string | null;
  contract_id?: string | null;
  recurring_template_id?: string | null;
  recurring_expense_template_id?: string | null;
  payment_method: string | null;
  notes: string | null;
  competence_date: string;
  due_date: string;
  scheduled_for: string | null;
  amount: string;
  status: "PENDING" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
  payments: EntryPayment[] | null;
}

export function entryStatus(
  row: Pick<TitleRow, "status" | "due_date" | "scheduled_for">,
  today: string,
): EntryStatus {
  if (row.status === "PAID" || row.status === "CANCELLED") return row.status;
  // data programada que chega não liquida: continua em aberto até o pagamento
  if (row.due_date < today) return "OVERDUE";
  if (row.status === "PARTIALLY_PAID") return "PARTIAL";
  return row.scheduled_for ? "SCHEDULED" : "PENDING";
}

function toEntry(type: EntryType, row: TitleRow, today: string): Entry {
  const payments = row.payments ?? [];
  return {
    id: row.id,
    type,
    description: row.description,
    categoryId: row.category_id,
    clientId: row.client_id,
    clientName: row.client?.trade_name ?? null,
    counterparty: (type === "REVENUE" ? row.counterparty : row.supplier_name) ?? null,
    costCenterId: row.cost_center_id ?? null,
    paymentMethod: row.payment_method,
    notes: row.notes,
    competenceDate: row.competence_date,
    dueDate: row.due_date,
    scheduledFor: row.scheduled_for,
    amount: Number(row.amount),
    paid: sumMoney(payments.filter((p) => !p.reversed_at).map((p) => p.amount)),
    status: entryStatus(row, today),
    generated: !!(row.contract_id || row.recurring_template_id || row.recurring_expense_template_id),
    source: row.contract_id
      ? "CONTRACT"
      : row.recurring_template_id || row.recurring_expense_template_id
        ? "RECURRENCE"
        : "MANUAL",
    payments,
  };
}

const PAYMENT_COLUMNS = "(id, amount, paid_at, reversed_at, financial_account_id)";

async function fetchTitles(type: EntryType, filters: EntryFilters): Promise<TitleRow[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const [table, payments] =
    type === "REVENUE" ? ["receivables", "receivable_payments"] : ["payables", "payable_payments"];
  const column = filters.basis === "competence" ? "competence_date" : "due_date";
  let query = supabase
    .from(table)
    .select(`*, client:clients(trade_name), payments:${payments}${PAYMENT_COLUMNS}`, { count: "exact" })
    .eq("organization_id", organizationId);
  if (filters.from) query = query.gte(column, filters.from);
  if (filters.to) query = query.lte(column, filters.to);
  if (filters.status === "OPEN") query = query.in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.clientId === "none") query = query.is("client_id", null);
  else if (filters.clientId) query = query.eq("client_id", filters.clientId);
  const { data, error, count } = await query.order(column, { ascending: true });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar lançamentos.", error);
  assertRowsNotTruncated(data ?? [], count, "Lançamentos (refine o período)");
  return data as TitleRow[];
}

// lançamentos criados pela central de importação (lote aplicado)
async function importedIds(ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  const supabase = await db();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase
      .from("import_batch_items")
      .select("entity_id")
      .in("entity", ["REVENUE", "EXPENSE"])
      .in("entity_id", ids.slice(i, i + 150));
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar a origem dos lançamentos.", error);
    for (const r of data ?? []) found.add(r.entity_id as string);
  }
  return found;
}

export async function listEntries(filters: EntryFilters = {}): Promise<Entry[]> {
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const types: EntryType[] = filters.type ? [filters.type] : ["REVENUE", "EXPENSE"];
  const groups = await Promise.all(
    types.map(async (type) => (await fetchTitles(type, filters)).map((row) => toEntry(type, row, today))),
  );
  const flat = groups.flat();
  const imported = await importedIds(flat.filter((e) => e.source === "MANUAL").map((e) => e.id));
  return flat
    .map((e) => (imported.has(e.id) ? { ...e, source: "IMPORTED" as const } : e))
    .filter((e) => !filters.status || filters.status === "OPEN" || e.status === filters.status)
    .filter((e) => !filters.accountId || e.payments.some((p) => !p.reversed_at && p.financial_account_id === filters.accountId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export async function paymentsSince(from: string): Promise<FlowPayment[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const groups = await Promise.all(
    (["receivable_payments", "payable_payments"] as const).map(async (table) => {
      const { data, error, count } = await supabase
        .from(table)
        .select("amount, paid_at", { count: "exact" })
        .eq("organization_id", organizationId)
        .is("reversed_at", null)
        .gte("paid_at", from);
      if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar o fluxo de caixa.", error);
      assertRowsNotTruncated(data ?? [], count, "Fluxo de caixa");
      const direction = table === "receivable_payments" ? ("IN" as const) : ("OUT" as const);
      return (data as Array<{ amount: string; paid_at: string }>).map((p) => ({ direction, date: p.paid_at, amount: p.amount }));
    }),
  );
  return groups.flat();
}

function fail(message: string, error: { message: string; code?: string }): never {
  const known: Record<string, string> = {
    QARVON_FUTURE_PAYMENT: "A data efetiva não pode ser futura. Use \"Agendado\".",
    QARVON_CATEGORY_KIND: "A categoria não corresponde ao tipo do lançamento.",
    QARVON_HAS_PAYMENTS: "Há pagamentos registrados (inclusive estornados): estorne antes de cancelar ou reduzir o valor; exclusão só sem histórico de pagamento.",
    QARVON_ACCOUNT_INACTIVE: "Conta financeira inativa ou inexistente.",
    QARVON_GENERATED_LOCKED: "Lançamento gerado por contrato ou recorrência: valor, competência e cliente não mudam. Cancele ou edite a recorrência.",
    QARVON_ENTRY_CANCELLED: "Lançamento cancelado não é alterado.",
    QARVON_PAYMENT_ALREADY_REVERSED: "Este pagamento já foi estornado.",
    QARVON_FORBIDDEN: "Apenas administradores podem executar esta ação.",
    QARVON_NOT_FOUND: "Registro não encontrado.",
    QARVON_INTERNAL_CLIENT: "Contas internas não recebem receita comercial: lance sem cliente.",
  };
  const found = Object.keys(known).find((code) => error.message?.includes(code));
  if (found) throw new AppError("VALIDATION_ERROR", known[found]);
  throw new AppError("DATABASE_ERROR", message, error);
}

export async function createEntry(input: unknown): Promise<void> {
  const e = createEntrySchema.parse(input);
  const supabase = await db();
  const paid = e.status === "PAID";
  const { error } = await supabase.rpc("create_financial_entry", {
    p_type: e.type,
    p_entry: {
      description: e.description,
      category_id: e.categoryId,
      client_id: e.clientId ?? null,
      counterparty: e.counterparty ?? null,
      payment_method: e.paymentMethod ?? null,
      notes: e.notes ?? null,
      cost_center_id: e.type === "EXPENSE" ? (e.costCenterId ?? null) : null,
      amount: e.amount,
      competence_date: e.competenceDate,
      due_date: e.dueDate,
      scheduled_for: e.status === "SCHEDULED" ? e.scheduledFor : null,
      request_id: e.requestId,
    },
    p_account_id: paid ? e.accountId : null,
    p_paid_at: paid ? e.paidAt : null,
  });
  if (error) fail("Falha ao salvar o lançamento.", error);
}

export async function updateEntry(input: unknown): Promise<void> {
  const e = updateEntrySchema.parse(input);
  const supabase = await db();
  // diff, auditoria e regras de título gerado ficam na RPC (atômica)
  const { error } = await supabase.rpc("update_financial_entry", {
    p_type: e.type,
    p_id: e.id,
    p_changes: {
      description: e.description,
      category_id: e.categoryId,
      client_id: e.clientId ?? null,
      counterparty: e.counterparty ?? null,
      payment_method: e.paymentMethod ?? null,
      notes: e.notes ?? null,
      cost_center_id: e.type === "EXPENSE" ? (e.costCenterId ?? null) : null,
      amount: e.amount,
      competence_date: e.competenceDate,
      due_date: e.dueDate,
      scheduled_for: e.scheduledFor ?? null,
    },
    p_reason: e.reason,
  });
  if (error) fail("Falha ao salvar o lançamento.", error);
}

export async function correctPayment(input: unknown): Promise<void> {
  const v = correctPaymentSchema.parse(input);
  const { error } = await (await db()).rpc("correct_entry_payment", {
    p_type: v.type, p_payment_id: v.paymentId, p_account_id: v.accountId, p_paid_at: v.paidAt, p_reason: v.reason,
  });
  if (error) fail("Falha ao corrigir o pagamento.", error);
}

export async function reversePayment(input: unknown): Promise<void> {
  const v = reversePaymentSchema.parse(input);
  const { error } = await (await db()).rpc("reverse_entry_payment", {
    p_type: v.type, p_payment_id: v.paymentId, p_reason: v.reason,
  });
  if (error) fail("Falha ao estornar o pagamento.", error);
}

export async function removeEntry(input: unknown): Promise<void> {
  const v = removeEntrySchema.parse(input);
  const { error } = await (await db()).rpc("remove_financial_entry", {
    p_type: v.type, p_id: v.id, p_mode: v.mode, p_reason: v.reason,
  });
  if (error) fail("Falha ao concluir a operação.", error);
}

export interface EntryAuditRow {
  id: string;
  action: string;
  changes: Record<string, unknown>;
  reason: string;
  actorName: string | null;
  createdAt: string;
}

export async function listEntryAudit(entryId: string): Promise<EntryAuditRow[]> {
  const { organizationId } = await getTenantContext();
  const { data, error } = await (await db())
    .from("financial_entry_audit")
    .select("id, action, changes, reason, created_at, actor:profiles(name)")
    .eq("organization_id", organizationId)
    .eq("entry_id", entryId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) fail("Falha ao consultar o histórico.", error);
  return (data ?? []).map((r: { id: string; action: string; changes: Record<string, unknown>; reason: string; created_at: string; actor: { name: string } | null }) => ({
    id: r.id, action: r.action, changes: r.changes, reason: r.reason, actorName: r.actor?.name ?? null, createdAt: r.created_at,
  }));
}

export async function createRecurringEntry(input: unknown): Promise<void> {
  const e = recurringEntrySchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { error } = await supabase.from("recurring_expense_templates").insert({
    organization_id: organizationId,
    kind: e.type,
    description: e.description,
    category_id: e.categoryId,
    client_id: e.clientId ?? null,
    supplier_name: e.counterparty ?? null,
    cost_center_id: e.type === "EXPENSE" ? (e.costCenterId ?? null) : null,
    amount: e.amount,
    due_day: e.dueDay,
    starts_at: e.startsAt,
    ends_at: e.endsAt ?? null,
  });
  if (error) fail("Falha ao salvar a recorrência.", error);
}

export async function editRecurrence(input: unknown): Promise<void> {
  const e = editRecurrenceSchema.parse(input);
  const supabase = await db();
  const changes = e.skip
    ? { skip: true }
    : {
        amount: e.amount,
        due_day: e.dueDay,
        category_id: e.categoryId,
        description: e.description,
        ...(e.scope === "FOLLOWING" && e.endsAt ? { ends_at: e.endsAt } : {}),
      };
  const { error } = await supabase.rpc("edit_recurrence", {
    p_template_id: e.templateId,
    p_month: `${e.month}-01`,
    p_scope: e.scope,
    p_changes: changes,
  });
  if (error?.message?.includes("QARVON_INVALID_INPUT")) {
    throw new AppError("VALIDATION_ERROR", "Mês fora da vigência desta recorrência.");
  }
  if (error) fail("Falha ao editar a recorrência.", error);
}

export async function interruptSeries(templateId: string): Promise<void> {
  const supabase = await db();
  const { error } = await supabase.rpc("interrupt_recurrence_series", { p_template_id: templateId });
  if (error) fail("Falha ao interromper a série.", error);
}

export async function setChecklistConfirmation(item: string, done: boolean): Promise<void> {
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const table = supabase.from("finance_checklist_confirmations");
  const { error } = done
    ? await table.insert({ organization_id: organizationId, item })
    : await table.delete().eq("organization_id", organizationId).eq("item", item);
  if (error && error.code !== "23505") fail("Falha ao registrar a revisão.", error);
}

// Registro gerencial: não cria título, pagamento nem movimento de caixa.
export async function saveClientLtv(input: unknown): Promise<void> {
  const l = ltvRecordSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { error } = await supabase.from("client_ltv_records").insert({
    organization_id: organizationId,
    client_id: l.clientId,
    historical_amount: l.historicalAmount,
    cutoff_date: l.cutoffDate,
    source: l.source,
    acquisition_cost: l.acquisitionCost,
    notes: l.notes ?? null,
  });
  if (error) fail("Falha ao salvar o LTV histórico.", error);
  const { error: clientError } = await supabase
    .from("clients")
    .update({ relationship_started_at: l.relationshipStartedAt })
    .eq("organization_id", organizationId)
    .eq("id", l.clientId);
  if (clientError) fail("LTV salvo, mas a data de início não foi atualizada.", clientError);
}

export async function setOpeningBalance(input: unknown): Promise<void> {
  const o = openingBalanceSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { error } = await supabase
    .from("financial_accounts")
    .update({ opening_balance: o.openingBalance, opening_date: o.openingDate })
    .eq("organization_id", organizationId)
    .eq("id", o.accountId);
  if (error) fail("Falha ao salvar o saldo de abertura.", error);
}

export async function createTransfer(input: unknown): Promise<void> {
  const t = transferSchema.parse(input);
  const { organizationId, organization } = await getTenantContext();
  if (t.transferredAt > dateInTimezone(organization.timezone)) {
    throw new AppError("VALIDATION_ERROR", "A transferência não pode ter data futura.");
  }
  const supabase = await db();
  const { error } = await supabase.from("financial_transfers").insert({
    organization_id: organizationId,
    from_account_id: t.fromAccountId,
    to_account_id: t.toAccountId,
    amount: t.amount,
    transferred_at: t.transferredAt,
    note: t.note ?? null,
  });
  if (error) fail("Falha ao registrar a transferência.", error);
}

export interface Transfer {
  id: string;
  from_account_id: string;
  to_account_id: string;
  amount: string;
  transferred_at: string;
  reversed_at: string | null;
}

export async function listTransfers(): Promise<Transfer[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { data, error } = await supabase
    .from("financial_transfers")
    .select("*")
    .eq("organization_id", organizationId)
    .order("transferred_at", { ascending: false })
    .limit(20);
  if (error) fail("Falha ao consultar transferências.", error);
  return data as Transfer[];
}

export async function reverseTransfer(id: string): Promise<void> {
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { error } = await supabase
    .from("financial_transfers")
    .update({ reversed_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", id)
    .is("reversed_at", null);
  if (error) fail("Falha ao estornar a transferência.", error);
}

export async function updateCategory(input: unknown): Promise<void> {
  const c = updateCategorySchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await db();
  const { error } = await supabase
    .from("financial_categories")
    .update({ name: c.name, dre_group: c.dreGroup })
    .eq("organization_id", organizationId)
    .eq("id", c.categoryId);
  if (error) fail("Falha ao atualizar a categoria (o grupo precisa combinar com o tipo).", error);
}
