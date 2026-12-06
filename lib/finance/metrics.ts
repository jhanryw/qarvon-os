import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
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
  extends PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> {
  eq(column: string, value: unknown): MetricsQueryBuilder;
  gte(column: string, value: unknown): MetricsQueryBuilder;
  lte(column: string, value: unknown): MetricsQueryBuilder;
  in(column: string, values: unknown[]): MetricsQueryBuilder;
}
interface MetricsClient {
  from(table: string): { select(columns: string): MetricsQueryBuilder };
}

async function metricsClient(): Promise<MetricsClient> {
  return (await createSupabaseClient()) as unknown as MetricsClient;
}

export interface PeriodRange {
  from: string;
  to: string;
}

// 24. Receita recebida (regime de caixa) — soma de receivable_payments
// no período, por data de pagamento.
export async function getReceivedRevenue(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("receivable_payments")
    .select("amount")
    .eq("organization_id", organizationId)
    .gte("paid_at", period.from)
    .lte("paid_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita recebida.", error);
  return sumAmount(data);
}

// 26. Despesa paga (regime de caixa).
export async function getPaidExpenses(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("payable_payments")
    .select("amount")
    .eq("organization_id", organizationId)
    .gte("paid_at", period.from)
    .lte("paid_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular despesa paga.", error);
  return sumAmount(data);
}

// 25. Receita por competência — nunca confundir com recebido (caixa).
export async function getCompetenceRevenue(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("receivables")
    .select("amount")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita por competência.", error);
  return sumAmount(data);
}

// 27. Despesa por competência.
export async function getCompetenceExpenses(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("payables")
    .select("amount")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular despesa por competência.", error);
  return sumAmount(data);
}

// Receita prevista: contas a receber ainda não totalmente recebidas,
// com vencimento no período — diferente de "por competência" (que
// inclui tudo da competência, recebido ou não) e de "contratada" (valor
// do contrato, pode nunca ter gerado um recebível ainda).
export async function getProjectedReceivables(period: PeriodRange): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("receivables")
    .select("amount")
    .eq("organization_id", organizationId)
    .gte("due_date", period.from)
    .lte("due_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita prevista.", error);
  return sumAmount(data);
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
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("contracts")
    .select("billing_type, monthly_value, total_value, starts_at, ends_at")
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular receita contratada futura.", error);

  let total = 0;
  for (const contract of (data ?? []) as unknown as ContractedFutureRevenueRow[]) {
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

    const months = countOverlapMonths(effectiveStartMonth, effectiveEndMonth);
    total += Number(contract.monthly_value) * months;
  }
  return total;
}

// 29. Contas a receber vencidas — due_date no passado, ainda não
// liquidada (nenhum job marca OVERDUE, ver migration de receivables).
export async function getOverdueReceivables(asOf: string): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("receivables")
    .select("amount")
    .eq("organization_id", organizationId)
    .lte("due_date", asOf)
    .in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular contas a receber vencidas.", error);
  return sumAmount(data);
}

// 30. Contas a pagar vencidas.
export async function getOverduePayables(asOf: string): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("payables")
    .select("amount")
    .eq("organization_id", organizationId)
    .lte("due_date", asOf)
    .in("status", ["PENDING", "PARTIALLY_PAID"]);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular contas a pagar vencidas.", error);
  return sumAmount(data);
}

// 28. Saldo de caixa (regime de caixa): soma do saldo inicial de todas
// as contas financeiras ativas + recebimentos - pagamentos até a data.
export async function getCashBalance(asOf: string): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();

  const { data: accounts, error: accountsError } = await supabase
    .from("financial_accounts")
    .select("initial_balance")
    .eq("organization_id", organizationId)
    .eq("active", true);
  if (accountsError) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", accountsError);

  const { data: receipts, error: receiptsError } = await supabase
    .from("receivable_payments")
    .select("amount")
    .eq("organization_id", organizationId)
    .lte("paid_at", asOf);
  if (receiptsError) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", receiptsError);

  const { data: payments, error: paymentsError } = await supabase
    .from("payable_payments")
    .select("amount")
    .eq("organization_id", organizationId)
    .lte("paid_at", asOf);
  if (paymentsError) throw new AppError("DATABASE_ERROR", "Falha ao calcular saldo de caixa.", paymentsError);

  return sumAmount(accounts, "initial_balance") + sumAmount(receipts) - sumAmount(payments);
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

  const { data: receivables, error: receivablesError } = await supabase
    .from("receivables")
    .select("id, amount, category_id, contract_id")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (receivablesError) throw new AppError("DATABASE_ERROR", "Falha ao consultar receitas para a DRE.", receivablesError);

  const { data: payables, error: payablesError } = await supabase
    .from("payables")
    .select("amount, category_id")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (payablesError) throw new AppError("DATABASE_ERROR", "Falha ao consultar despesas para a DRE.", payablesError);

  const receivableRows = (receivables ?? []) as unknown as Array<{
    id: string;
    amount: string;
    category_id: string | null;
    contract_id: string | null;
  }>;
  const contractReceivableIds = receivableRows.filter((r) => r.contract_id !== null).map((r) => r.id);

  // Receitas geradas por contrato têm a classificação em
  // receivable_category_splits (rateio por serviço, imutável no momento
  // da geração — docs/DECISIONS.md #43), não em receivables.category_id.
  let splitsByReceivableId = new Map<string, Array<{ category_id: string | null; amount: string }>>();
  if (contractReceivableIds.length > 0) {
    const { data: splits, error: splitsError } = await supabase
      .from("receivable_category_splits")
      .select("receivable_id, category_id, amount")
      .eq("organization_id", organizationId)
      .in("receivable_id", contractReceivableIds);
    if (splitsError) {
      throw new AppError("DATABASE_ERROR", "Falha ao consultar rateio de receitas para a DRE.", splitsError);
    }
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
  for (const row of (payables ?? []) as unknown as Array<{ amount: string; category_id: string | null }>) {
    const category = row.category_id ? categoryById.get(row.category_id) : null;
    if (!category) continue;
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
  };
}

// 31b. Receita por categoria de serviço (Fase 8, indicador financeiro) —
// agrega as mesmas linhas de receita da DRE (getDre) por categoria, sem
// nova consulta paralela (CLAUDE.md §9 / instrução do usuário "não
// duplique consultas"). Reusado pelo Financeiro e pelo dashboard
// gerencial.
export function summarizeRevenueByCategory(dre: DreResult): RevenueByCategory[] {
  const byCategory = new Map<string, RevenueByCategory>();
  for (const line of dre.lines) {
    if (line.group !== "GROSS_REVENUE") continue;
    const existing = byCategory.get(line.categoryName);
    if (existing) {
      existing.amount += line.amount;
    } else {
      byCategory.set(line.categoryId, { categoryId: line.categoryId, categoryName: line.categoryName, amount: line.amount });
    }
  }
  return Array.from(byCategory.values()).sort((a, b) => b.amount - a.amount);
}

// 32. MRR simplificado: soma de contracts.monthly_value de contratos
// RECURRING com status ACTIVE. "A metodologia exata será especificada
// antes da implementação de contratos complexos" (docs/METRICS.md §32)
// — aqui os contratos são simples (um valor mensal fixo por contrato),
// por isso a soma direta é válida; não é Net MRR, não desconta churn.
export async function getMrr(): Promise<number> {
  const { organizationId } = await getTenantContext();
  const supabase = await metricsClient();
  const { data, error } = await supabase
    .from("contracts")
    .select("monthly_value")
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE")
    .eq("billing_type", "RECURRING");
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao calcular MRR.", error);
  return sumAmount(data, "monthly_value");
}

// ARR = MRR × 12 — derivação direta e não ambígua do MRR simplificado
// acima (mesmas ressalvas: contratos RECURRING ativos, sem projeção de
// churn/expansão). Não confundir com receita contratada total do ano
// (que incluiria contratos ONE_TIME e reajustes futuros).
export async function getArr(): Promise<number> {
  const mrr = await getMrr();
  return mrr * 12;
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

  const { data: receivables, error: receivablesError } = await supabase
    .from("receivables")
    .select("client_id, amount")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (receivablesError) throw new AppError("DATABASE_ERROR", "Falha ao consultar receita por cliente.", receivablesError);

  const { data: payables, error: payablesError } = await supabase
    .from("payables")
    .select("client_id, amount")
    .eq("organization_id", organizationId)
    .gte("competence_date", period.from)
    .lte("competence_date", period.to)
    .in("status", ["PENDING", "PARTIALLY_PAID", "PAID"]);
  if (payablesError) throw new AppError("DATABASE_ERROR", "Falha ao consultar custos por cliente.", payablesError);

  const revenueByClient = new Map<string, number>();
  for (const row of (receivables ?? []) as unknown as Array<{ client_id: string; amount: string }>) {
    revenueByClient.set(row.client_id, (revenueByClient.get(row.client_id) ?? 0) + Number(row.amount));
  }
  const costByClient = new Map<string, number>();
  for (const row of (payables ?? []) as unknown as Array<{ client_id: string | null; amount: string }>) {
    if (!row.client_id) continue;
    costByClient.set(row.client_id, (costByClient.get(row.client_id) ?? 0) + Number(row.amount));
  }

  const clientIds = [...new Set([...revenueByClient.keys(), ...costByClient.keys()])];
  if (clientIds.length === 0) return [];

  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name")
    .eq("organization_id", organizationId)
    .in("id", clientIds);
  if (clientsError) throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", clientsError);
  const nameById = new Map(
    ((clients ?? []) as unknown as Array<{ id: string; trade_name: string }>).map((c) => [c.id, c.trade_name]),
  );

  return clientIds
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
  return ((rows ?? []) as unknown as Array<Record<string, string>>).reduce(
    (sum, row) => sum + Number(row[field] ?? 0),
    0,
  );
}
