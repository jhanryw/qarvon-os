import { applyDueAmendments } from "@/lib/contracts/amendments";
import { cache } from "react";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { assertRowsNotTruncated } from "@/lib/supabase/row-integrity";
import { measurePerf } from "@/lib/observability/performance-logging";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import {
  computeMrr,
  supersededContracts,
  sumMoney,
  sumOpenBalance,
  summarizeRevenueByCategory,
  accountBalances,
  accountBreakdown,
  type AccountBreakdown,
  type AccountBase,
  type CashMovement,
  type MrrContract,
  type TitleWithPayments,
} from "@/lib/finance/calculations";
import { computeNonContractRecurring, type ProjectionTemplate } from "@/lib/finance/projection";
import type { FinancialCategoryDreGroup } from "@/lib/finance/queries";

// docs/METRICS.md §24-36 ("FINANCEIRO") — cada métrica aqui corresponde
// a uma entrada específica do dicionário, com o mesmo regime (caixa vs.
// competência) e a mesma definição. Nunca misturar os dois regimes
// (CLAUDE.md §8, docs/METRICS.md §31). Churn MRR, Net New MRR, CAC e LTV
// (§33-36) foram deliberadamente NÃO implementados aqui: o dicionário
// pede histórico contratual suficiente / metodologia aprovada / custos
// corretamente atribuídos antes de implementar, o que ainda não existe
// (CLAUDE.md §7 — não aproximar).

interface MetricsQueryBuilder
  extends PromiseLike<{ data: unknown[] | null; error: { message: string } | null; count: number | null }> {
  eq(column: string, value: unknown): MetricsQueryBuilder;
  gte(column: string, value: unknown): MetricsQueryBuilder;
  lte(column: string, value: unknown): MetricsQueryBuilder;
  in(column: string, values: unknown[]): MetricsQueryBuilder;
  is(column: string, value: null): MetricsQueryBuilder;
  lt(column: string, value: unknown): MetricsQueryBuilder;
}
interface MetricsClient {
  from(table: string): {
    select(columns: string, options?: { count: "exact" }): MetricsQueryBuilder;
  };
}

async function metricsClient(): Promise<MetricsClient> {
  return (await createSupabaseClient()) as unknown as MetricsClient;
}

export { summarizeRevenueByCategory };

const nonOperatingCategoryIds = cache(async function (organizationId: string): Promise<Set<string>> {
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("financial_categories")
    .select("id, dre_group")
    .eq("organization_id", organizationId);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar categorias financeiras.", error);
  const rows = (data ?? []) as Array<{ id: string; dre_group: string }>;
  return new Set(rows.filter((c) => c.dre_group === "NON_OPERATING").map((c) => c.id));
});

export interface PeriodRange {
  from: string;
  to: string;
}

// 24. Receita recebida (regime de caixa) — soma de receivable_payments
// no período, por data de pagamento.
export async function getReceivedRevenue(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("receivable_payments")
    .select("amount, title:receivables(category_id)", { count: "exact" })
    .eq("organization_id", organizationId)
    .is("reversed_at", null)
    .gte("paid_at", period.from)
    .lte("paid_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita recebida.", error);
  assertRowsNotTruncated(data ?? [], count, "Cálculo de receita recebida");
  // aportes, empréstimos, distribuição etc. não são receita nem despesa
  const excluded = await nonOperatingCategoryIds(organizationId);
  return sumAmount(
    ((data ?? []) as Array<{ title?: { category_id: string | null } | null }>).filter(
      (row) => !excluded.has(row.title?.category_id ?? ""),
    ),
  );
}

// 26. Despesa paga (regime de caixa).
export async function getPaidExpenses(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("payable_payments")
    .select("amount, title:payables(category_id)", { count: "exact" })
    .eq("organization_id", organizationId)
    .is("reversed_at", null)
    .gte("paid_at", period.from)
    .lte("paid_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular despesa paga.", error);
  assertRowsNotTruncated(data ?? [], count, "Cálculo de despesa paga");
  // aportes, empréstimos, distribuição etc. não são receita nem despesa
  const excluded = await nonOperatingCategoryIds(organizationId);
  return sumAmount(
    ((data ?? []) as Array<{ title?: { category_id: string | null } | null }>).filter(
      (row) => !excluded.has(row.title?.category_id ?? ""),
    ),
  );
}

interface PeriodReceivableRow {
  id: string;
  amount: string;
  category_id: string | null;
  contract_id: string | null;
  client_id: string | null;
}
interface PeriodPayableRow {
  amount: string;
  category_id: string | null;
  client_id: string | null;
}

// getCompetenceRevenue, getDre e getClientProfitability consultavam
// receivables (e getCompetenceExpenses, getDre e getClientProfitability
// consultavam payables) com o EXATO mesmo filtro — competence_date no
// período + status em aberto/pago — de forma independente. No dashboard
// gerencial e no dashboard financeiro, que chamam as três juntas via
// Promise.all, isso eram 3 leituras redundantes de receivables e 3 de
// payables numa mesma requisição (auditoria de performance, fase 2).
// cache() do React deduplica dentro da mesma requisição quando chamado
// com o mesmo `period` (mesma referência, como ocorre nos dois
// agregadores) — nunca entre requisições diferentes.
const getPeriodFinancialRows = cache(async function getPeriodFinancialRows(
  period: PeriodRange,
): Promise<{ receivables: PeriodReceivableRow[]; payables: PeriodPayableRow[] }> {
  return measurePerf("finance.getPeriodFinancialRows", async () => getPeriodFinancialRowsUncached(period));
});

async function getPeriodFinancialRowsUncached(
  period: PeriodRange,
): Promise<{ receivables: PeriodReceivableRow[]; payables: PeriodPayableRow[] }> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();

  const [receivablesResult, payablesResult] = await Promise.all([
    supabase
      .from("receivables")
      .select("id, amount, category_id, contract_id, client_id", { count: "exact" })
      .eq("organization_id", organizationId)
      .gte("competence_date", period.from)
      .lte("competence_date", period.to)
      .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]),
    supabase
      .from("payables")
      .select("amount, category_id, client_id", { count: "exact" })
      .eq("organization_id", organizationId)
      .gte("competence_date", period.from)
      .lte("competence_date", period.to)
      .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]),
  ]);
  if (receivablesResult.error) {
    throw new AppError("DATABASE_ERROR", "Falha ao calcular receita por competência.", receivablesResult.error);
  }
  if (payablesResult.error) {
    throw new AppError("DATABASE_ERROR", "Falha ao calcular despesa por competência.", payablesResult.error);
  }
  assertRowsNotTruncated(receivablesResult.data ?? [], receivablesResult.count, "Receitas por competência");
  assertRowsNotTruncated(payablesResult.data ?? [], payablesResult.count, "Despesas por competência");
  const excluded = await nonOperatingCategoryIds(organizationId);
  const operating = <T extends { category_id: string | null }>(rows: unknown[] | null) =>
    ((rows ?? []) as T[]).filter((row) => !excluded.has(row.category_id ?? ""));
  return {
    receivables: operating<PeriodReceivableRow>(receivablesResult.data),
    payables: operating<PeriodPayableRow>(payablesResult.data),
  };
}

// 25. Receita por competência — nunca confundir com recebido (caixa).
export async function getCompetenceRevenue(period: PeriodRange): Promise<number> {
  const { receivables } = await getPeriodFinancialRows(period);
  return sumAmount(receivables);
}

// 27. Despesa por competência.
export async function getCompetenceExpenses(period: PeriodRange): Promise<number> {
  const { payables } = await getPeriodFinancialRows(period);
  return sumAmount(payables);
}

// Receita prevista: contas a receber ainda não totalmente recebidas,
// com vencimento no período — diferente de "por competência" (que
// inclui tudo da competência, recebido ou não) e de "contratada" (valor
// do contrato, pode nunca ter gerado um recebível ainda).
export async function getProjectedReceivables(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("receivables")
    .select("amount, category_id", { count: "exact" })
    .eq("organization_id", organizationId)
    .gte("due_date", period.from)
    .lte("due_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita prevista.", error);
  assertRowsNotTruncated(data ?? [], count, "Receita prevista");
  const excluded = await nonOperatingCategoryIds(organizationId);
  return sumAmount(((data ?? []) as Array<{ category_id?: string | null }>).filter((r) => !excluded.has(r.category_id ?? "")));
}

function countOverlapMonths(rangeStartMonth: string, rangeEndMonth: string): number {
  // rangeStartMonth/rangeEndMonth: "YYYY-MM" normalizados ao dia 1 — conta
  // meses-calendário inclusive, mesma granularidade de "uma mensalidade
  // por competência" usada em generateReceivablesFromActiveContracts
  // (nunca fração de mês por dia).
  const [startYear, startMonth] = rangeStartMonth.split("-").map(Number);
  const [endYear, endMonth] = rangeEndMonth.split("-").map(Number);
  return (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
}

function toMonthKey(date: string): string {
  return date.slice(0, 7); // "YYYY-MM"
}

interface ContractedFutureRevenueRow {
  id: string;
  renewed_from_contract_id: string | null;
  status: string;
  billing_type: "ONE_TIME" | "RECURRING";
  monthly_value: string | null;
  total_value: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

// Receita contratada futura (CLAUDE.md §7, Etapa 4 — não existe no
// dicionário até agora; adicionada aqui e documentada em
// docs/METRICS.md). Diferente de "receita prevista" (§98 acima, baseada
// em receivables JÁ gerados) e de "MRR" (getMrr, só o valor mensal
// corrente, sem horizonte): esta métrica soma o valor CONTRATADO que
// ainda vai se tornar receita dentro do horizonte [period.from,
// period.to] selecionado, mesmo que o receivable daquela competência
// ainda não tenha sido gerado.
//
// Regra crítica (pedido explícito do proprietário): um contrato
// RECURRING de prazo indeterminado (ends_at nulo) NUNCA é projetado
// além do horizonte selecionado — representar isso como receita
// garantida "para sempre" seria inventar um número que não existe
// (CLAUDE.md §7). O horizonte (period.to) é sempre o limite superior
// efetivo, contrato com ends_at ou não.
export async function getContractedFutureRevenue(period: PeriodRange): Promise<number> {
  await applyDueAmendments();
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("contracts")
    .select("id, renewed_from_contract_id, status, billing_type, monthly_value, total_value, starts_at, ends_at", { count: "exact" })
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita contratada futura.", error);
  assertRowsNotTruncated(data ?? [], count, "Contratos ativos (receita contratada futura)");

  let total = 0;
  const rows = (data ?? []) as unknown as ContractedFutureRevenueRow[];
  const superseded = supersededContracts(rows);
  for (const contract of rows) {
    if (contract.billing_type === "ONE_TIME") {
      if (contract.total_value && contract.starts_at && contract.starts_at >= period.from && contract.starts_at <= period.to) {
        total += Number(contract.total_value);
      }
      continue;
    }

    if (!contract.monthly_value || !contract.starts_at) continue;
    // Limite efetivo = o MENOR entre o fim do contrato (se houver) e o
    // fim do horizonte selecionado — nunca o inverso, mesmo com
    // vigência indeterminada.
    const effectiveEndMonth = contract.ends_at
      ? toMonthKey(contract.ends_at < period.to ? contract.ends_at : period.to)
      : toMonthKey(period.to);
    const effectiveStartMonth = toMonthKey(contract.starts_at > period.from ? contract.starts_at : period.from);
    if (effectiveStartMonth > effectiveEndMonth) continue;

    let months = countOverlapMonths(effectiveStartMonth, effectiveEndMonth);
    // Meses a partir do início da renovação pertencem ao contrato novo.
    const renewedSince = superseded.get(contract.id);
    if (renewedSince !== undefined) {
      const renewalMonth = renewedSince ? toMonthKey(renewedSince) : effectiveStartMonth;
      if (renewalMonth <= effectiveStartMonth) continue;
      if (renewalMonth <= effectiveEndMonth) months = countOverlapMonths(effectiveStartMonth, renewalMonth) - 1;
    }
    total += Number(contract.monthly_value) * months;
  }
  return total;
}

// 29/30. Vencidos: saldo em aberto (valor menos pagamentos não estornados) de
// títulos com vencimento ANTERIOR a `asOf` — o que vence hoje não é vencido.
async function getOverdueBalance(
  table: "receivables" | "payables",
  paymentsTable: "receivable_payments" | "payable_payments",
  asOf: string | null,
  label: string,
): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  let query = supabase
    .from(table)
    .select(`amount, payments:${paymentsTable}(amount, reversed_at)`, { count: "exact" })
    .eq("organization_id", organizationId);
  if (asOf !== null) query = query.lt("due_date", asOf);
  const { data, error, count } = await query.in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", `Falha ao calcular ${label.toLowerCase()}.`, error);
  assertRowsNotTruncated(data ?? [], count, label);
  return sumOpenBalance((data ?? []) as TitleWithPayments[]);
}

// Saldo em aberto total (vencido ou não), mesma base dos vencidos.
export async function getOpenReceivables(): Promise<number> {
  return getOverdueBalance("receivables", "receivable_payments", null, "Contas a receber");
}

export async function getOpenPayables(): Promise<number> {
  return getOverdueBalance("payables", "payable_payments", null, "Contas a pagar");
}

export async function getOverdueReceivables(asOf: string): Promise<number> {
  return getOverdueBalance("receivables", "receivable_payments", asOf, "Contas a receber vencidas");
}

export async function getOverduePayables(asOf: string): Promise<number> {
  return getOverdueBalance("payables", "payable_payments", asOf, "Contas a pagar vencidas");
}

export interface CashBalanceFilter {
  // Restringe saldo inicial E movimentações às mesmas contas.
  accountIds?: string[];
}

// 28. Saldo de caixa (regime de caixa): saldo inicial + recebimentos -
// pagamentos não estornados até a data. Contas inativas continuam compondo
// o saldo (decisão D6): inativar só impede novas movimentações.
export async function getCashBalance(asOf: string, filter: CashBalanceFilter = {}): Promise<number> {
  return sumMoney([...(await getAccountBalances(asOf, filter)).values()]);
}

// Saldo por conta: abertura/saldo inicial + liquidações não estornadas +
// transferências (que se anulam no total). Ver accountBalances.
async function loadCashMovements(asOf: string, filter: CashBalanceFilter): Promise<{ accounts: AccountBase[]; movements: CashMovement[] }> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();

  let accountsQuery = supabase
    .from("financial_accounts")
    .select("id, initial_balance, opening_balance, opening_date", { count: "exact" })
    .eq("organization_id", organizationId);
  if (filter.accountIds) accountsQuery = accountsQuery.in("id", filter.accountIds);
  const { data: accounts, error: accountsError, count: accountsCount } = await accountsQuery;
  if (accountsError) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", accountsError);
  assertRowsNotTruncated(accounts ?? [], accountsCount, "Contas financeiras (saldo de caixa)");

  // Sem limite inferior de data (soma desde o início da organização) —
  // a consulta mais vulnerável a crescer indefinidamente deste módulo.
  async function movements(table: "receivable_payments" | "payable_payments", sign: 1 | -1, label: string) {
    let query = supabase
      .from(table)
      .select("amount, paid_at, financial_account_id", { count: "exact" })
      .eq("organization_id", organizationId)
      .is("reversed_at", null)
      .lte("paid_at", asOf);
    if (filter.accountIds) query = query.in("financial_account_id", filter.accountIds);
    const { data, error, count } = await query;
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", error);
    assertRowsNotTruncated(data ?? [], count, label);
    return ((data ?? []) as Array<{ amount: string; paid_at: string; financial_account_id: string }>).map(
      (p): CashMovement => ({ accountId: p.financial_account_id, date: p.paid_at, amount: p.amount, sign, kind: sign === 1 ? "RECEIPT" : "PAYMENT" }),
    );
  }
  const receipts = await movements("receivable_payments", 1, "Recebimentos acumulados (saldo de caixa)");
  const payments = await movements("payable_payments", -1, "Pagamentos acumulados (saldo de caixa)");

  const { data: transfers, error: transfersError, count: transfersCount } = await supabase
    .from("financial_transfers")
    .select("amount, transferred_at, from_account_id, to_account_id", { count: "exact" })
    .eq("organization_id", organizationId)
    .is("reversed_at", null)
    .lte("transferred_at", asOf);
  if (transfersError) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", transfersError);
  assertRowsNotTruncated(transfers ?? [], transfersCount, "Transferências (saldo de caixa)");
  const moved = (
    (transfers ?? []) as Array<{ amount: string; transferred_at: string; from_account_id: string; to_account_id: string }>
  ).flatMap((t): CashMovement[] => [
    { accountId: t.from_account_id, date: t.transferred_at, amount: t.amount, sign: -1, kind: "TRANSFER_OUT" },
    { accountId: t.to_account_id, date: t.transferred_at, amount: t.amount, sign: 1, kind: "TRANSFER_IN" },
  ]);

  return { accounts: (accounts ?? []) as AccountBase[], movements: [...receipts, ...payments, ...moved] };
}

export async function getAccountBalances(asOf: string, filter: CashBalanceFilter = {}): Promise<Map<string, number>> {
  const { accounts, movements } = await loadCashMovements(asOf, filter);
  return accountBalances(accounts, movements, asOf);
}

// Componentes do saldo por conta (abertura, recebimentos, pagamentos, transferências).
export async function getAccountBreakdown(asOf: string): Promise<Map<string, AccountBreakdown>> {
  const { accounts, movements } = await loadCashMovements(asOf, {});
  return accountBreakdown(accounts, movements, asOf);
}

export interface DreLine {
  group: FinancialCategoryDreGroup;
  categoryId: string;
  categoryName: string;
  amount: number;
}

export interface DreResult {
  grossRevenue: number;
  deductions: number;
  netRevenue: number;
  directCosts: number;
  grossMargin: number;
  operatingExpenses: number;
  operatingResult: number;
  lines: DreLine[];
  // Receita do período sem categoria resolvida (manual sem categoria, ou
  // contrato sem rateio salvo/rateio incompleto) — nunca omitida
  // silenciosamente (docs/DECISIONS.md #43), só fica fora dos grupos da
  // DRE até ser classificada.
  pendingClassificationRevenue: number;
  pendingClassificationExpenses: number;
}

export interface RevenueByCategory {
  categoryId: string;
  categoryName: string;
  amount: number;
}

// 31. DRE gerencial, regime de competência (docs/PRODUCT.md §19):
// Receita Bruta - Deduções = Receita Líquida - Custos Diretos = Margem
// Bruta - Despesas Operacionais = Resultado Operacional. Categorias sem
// financial_categories.category_id (null) não entram em nenhum grupo —
// aparecem só no total de receita/despesa por competência, nunca
// silenciosamente somadas a um grupo da DRE (CLAUDE.md §7).
export async function getDre(period: PeriodRange): Promise<DreResult> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();

  const { data: categories, error: categoriesError } = await supabase
    .from("financial_categories")
    .select("id, name, dre_group")
    .eq("organization_id", organizationId);
  if (categoriesError) throw new AppError("DATABASE_ERROR", "Falha ao consultar categorias para a DRE.", categoriesError);
  const categoryById = new Map(
    ((categories ?? []) as unknown as Array<{ id: string; name: string; dre_group: FinancialCategoryDreGroup }>).map(
      (c) => [c.id, c],
    ),
  );

  const { receivables: receivableRows, payables } = await getPeriodFinancialRows(period);
  const contractReceivableIds = receivableRows.filter((r) => r.contract_id !== null).map((r) => r.id);

  // Receitas geradas por contrato têm a classificação em
  // receivable_category_splits (rateio por serviço, imutável no momento
  // da geração — docs/DECISIONS.md #43), não em receivables.category_id.
  let splitsByReceivableId = new Map<string, Array<{ category_id: string | null; amount: string }>>();
  if (contractReceivableIds.length > 0) {
    const { data: splits, error: splitsError, count: splitsCount } = await supabase
      .from("receivable_category_splits")
      .select("receivable_id, category_id, amount", { count: "exact" })
      .eq("organization_id", organizationId)
      .in("receivable_id", contractReceivableIds);
    if (splitsError) {
      throw new AppError("DATABASE_ERROR", "Falha ao consultar rateio de receitas para a DRE.", splitsError);
    }
    assertRowsNotTruncated(splits ?? [], splitsCount, "Rateio de receitas para a DRE");
    splitsByReceivableId = new Map();
    for (const row of (splits ?? []) as unknown as Array<{
      receivable_id: string;
      category_id: string | null;
      amount: string;
    }>) {
      const list = splitsByReceivableId.get(row.receivable_id) ?? [];
      list.push({ category_id: row.category_id, amount: row.amount });
      splitsByReceivableId.set(row.receivable_id, list);
    }
  }

  const lines: DreLine[] = [];
  let grossRevenue = 0;
  let deductions = 0;
  let directCosts = 0;
  let operatingExpenses = 0;
  let pendingClassificationRevenue = 0;
  let pendingClassificationExpenses = 0;

  function applyRevenue(categoryId: string | null, amount: number) {
    const category = categoryId ? categoryById.get(categoryId) : null;
    if (!category) {
      pendingClassificationRevenue += amount;
      return;
    }
    lines.push({ group: category.dre_group, categoryId: category.id, categoryName: category.name, amount });
    if (category.dre_group === "GROSS_REVENUE") grossRevenue += amount;
    if (category.dre_group === "DEDUCTION") deductions += amount;
  }

  for (const row of receivableRows) {
    if (row.contract_id === null) {
      applyRevenue(row.category_id, Number(row.amount));
      continue;
    }
    const splits = splitsByReceivableId.get(row.id);
    if (!splits || splits.length === 0) {
      // Contrato sem rateio salvo ainda (ex.: gerado antes desta
      // funcionalidade existir) — pendente de classificação, nunca
      // omitido da DRE.
      pendingClassificationRevenue += Number(row.amount);
      continue;
    }
    for (const split of splits) {
      applyRevenue(split.category_id, Number(split.amount));
    }
  }
  for (const row of payables) {
    const category = row.category_id ? categoryById.get(row.category_id) : null;
    if (!category) {
      pendingClassificationExpenses += Number(row.amount);
      continue;
    }
    const amount = Number(row.amount);
    lines.push({ group: category.dre_group, categoryId: category.id, categoryName: category.name, amount });
    if (category.dre_group === "DIRECT_COST") directCosts += amount;
    if (category.dre_group === "OPERATING_EXPENSE") operatingExpenses += amount;
  }

  const netRevenue = grossRevenue - deductions;
  const grossMargin = netRevenue - directCosts;
  const operatingResult = grossMargin - operatingExpenses;

  return {
    grossRevenue,
    deductions,
    netRevenue,
    directCosts,
    grossMargin,
    operatingExpenses,
    operatingResult,
    lines,
    pendingClassificationRevenue,
    pendingClassificationExpenses,
  };
}

// 32. MRR: ver computeMrr (lib/finance/calculations.ts). `asOf` é a data de
// referência (padrão: hoje no fuso da organização). O status do contrato é o
// ATUAL: para datas passadas, contratos já encerrados não são reconstituídos.
export async function getMrr(asOf?: string): Promise<number> {
  await applyDueAmendments(); // aditivos vencidos entram no MRR antes do cálculo
  const { organizationId, organization } = await getTenantContext();
  const referenceDate = asOf ?? dateInTimezone(organization.timezone);
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("contracts")
    .select("id, renewed_from_contract_id, client_id, billing_type, status, monthly_value, starts_at, ends_at", { count: "exact" })
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE")
    .eq("billing_type", "RECURRING");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular MRR.", error);
  assertRowsNotTruncated(data ?? [], count, "Contratos recorrentes ativos (MRR)");
  return computeMrr((data ?? []) as MrrContract[], referenceDate);
}

// ARR = MRR × 12 — derivação direta e não ambígua do MRR simplificado
// acima (mesmas ressalvas: contratos RECURRING ativos, sem projeção de
// churn/expansão). Não confundir com receita contratada total do ano
// (que incluiria contratos ONE_TIME e reajustes futuros).
export async function getArr(): Promise<number> {
  const mrr = await getMrr();
  return mrr * 12;
}

// Receita recorrente. MRR contratual continua em getMrr; aqui só o que NÃO vem
// de contrato (um título nunca tem as duas origens).
export async function getNonContractMrr(asOf?: string): Promise<number> {
  const { organizationId, organization } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("recurring_expense_templates")
    .select("*", { count: "exact" })
    .eq("organization_id", organizationId)
    .eq("kind", "REVENUE");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita recorrente.", error);
  assertRowsNotTruncated(data ?? [], count, "Recorrências de receita");
  const excluded = await nonOperatingCategoryIds(organizationId);
  return computeNonContractRecurring(
    ((data ?? []) as Array<ProjectionTemplate & { category_id: string | null }>).filter(
      (t) => !excluded.has(t.category_id ?? ""),
    ),
    asOf ?? dateInTimezone(organization.timezone),
  );
}

export interface RecurringRevenue {
  contractual: number;
  nonContractual: number;
  total: number;
}

export async function getRecurringRevenue(asOf?: string): Promise<RecurringRevenue> {
  const [contractual, nonContractual] = await Promise.all([getMrr(asOf), getNonContractMrr(asOf)]);
  return { contractual, nonContractual, total: sumMoney([contractual, nonContractual]) };
}

// Recebimentos válidos no período de títulos de contrato recorrente ou de
// recorrência de receita.
export async function getReceivedRecurringRevenue(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error, count } = await supabase
    .from("receivable_payments")
    .select("amount, title:receivables(category_id, recurring_template_id, contract:contracts(billing_type))", { count: "exact" })
    .eq("organization_id", organizationId)
    .is("reversed_at", null)
    .gte("paid_at", period.from)
    .lte("paid_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita recorrente recebida.", error);
  assertRowsNotTruncated(data ?? [], count, "Receita recorrente recebida");
  const excluded = await nonOperatingCategoryIds(organizationId);
  type Row = {
    amount: string;
    title: { category_id: string | null; recurring_template_id: string | null; contract: { billing_type: string } | null } | null;
  };
  return sumAmount(
    ((data ?? []) as unknown as Row[]).filter(
      (r) =>
        !excluded.has(r.title?.category_id ?? "") &&
        (!!r.title?.recurring_template_id || r.title?.contract?.billing_type === "RECURRING"),
    ),
  );
}

export interface ClientProfitability {
  clientId: string;
  clientName: string;
  revenue: number;
  directCosts: number;
  contributionMargin: number;
}

// Rentabilidade por cliente: receita por competência do cliente menos
// despesas DIRETAMENTE atribuídas a ele (payables.client_id). Custos
// indiretos/estrutura da agência (payables sem client_id) NÃO são
// rateados aqui — ratear sem um critério de rateio definido seria
// estimar com dado incompleto (CLAUDE.md §7, docs/specs/08-finance.md).
// O resultado é margem de contribuição (só custos diretos), nunca deve
// ser apresentado como lucro líquido.
export async function getClientProfitability(period: PeriodRange): Promise<ClientProfitability[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();

  const { receivables, payables } = await getPeriodFinancialRows(period);

  const revenueByClient = new Map<string, number>();
  for (const row of receivables) {
    if (!row.client_id) continue;
    revenueByClient.set(row.client_id, (revenueByClient.get(row.client_id) ?? 0) + Number(row.amount));
  }
  const costByClient = new Map<string, number>();
  for (const row of payables) {
    if (!row.client_id) continue;
    costByClient.set(row.client_id, (costByClient.get(row.client_id) ?? 0) + Number(row.amount));
  }

  const clientIds = [...new Set([...revenueByClient.keys(), ...costByClient.keys()])];
  if (clientIds.length === 0) return [];

  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name, is_internal")
    .eq("organization_id", organizationId)
    .in("id", clientIds);
  if (clientsError) throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", clientsError);
  const nameById = new Map(
    ((clients ?? []) as unknown as Array<{ id: string; trade_name: string }>).map((c) => [c.id, c.trade_name]),
  );

  // Contas internas não são clientes comerciais: ficam fora do ranking (B21).
  const internalIds = new Set(
    ((clients ?? []) as unknown as Array<{ id: string; is_internal?: boolean }>)
      .filter((c) => c.is_internal)
      .map((c) => c.id),
  );
  return clientIds
    .filter((clientId) => !internalIds.has(clientId))
    .map((clientId) => {
      const revenue = revenueByClient.get(clientId) ?? 0;
      const directCosts = costByClient.get(clientId) ?? 0;
      return {
        clientId,
        clientName: nameById.get(clientId) ?? "Cliente não encontrado",
        revenue,
        directCosts,
        contributionMargin: revenue - directCosts,
      };
    })
    .sort((a, b) => b.contributionMargin - a.contributionMargin);
}

function sumAmount(rows: unknown[] | null, field = "amount"): number {
  return sumMoney(((rows ?? []) as unknown as Array<Record<string, string>>).map((row) => row[field]));
}
