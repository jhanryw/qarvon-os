// Coleta do Cockpit. NÃO calcula métricas próprias: chama as funções dos
// módulos de origem e só anota definição, fonte, período e disponibilidade.
import { portfolio as budgetPortfolio } from "@/lib/ad-budget/engine";
import { loadPositions } from "@/lib/ad-budget/load";
import { loadSettings } from "@/lib/performance/load";
import type { ReportData } from "@/lib/performance/report";
import { requireExecutive } from "@/lib/cockpit/access";
import { can, type UserRole } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import {
  getCashBalance,
  getCompetenceRevenue,
  getDre,
  getMrr,
  getNonContractMrr,
  getReceivedRecurringRevenue,
  getOpenPayables,
  getOpenReceivables,
  getOverduePayables,
  getOverdueReceivables,
  getPaidExpenses,
  getReceivedRevenue,
} from "@/lib/finance/metrics";
import { getPortfolio } from "@/lib/finance/portfolio-queries";
import { getCashForecast } from "@/lib/finance/projection-queries";
import { projectHorizons } from "@/lib/finance/projection";
import { sumMoney } from "@/lib/finance/calculations";
import { derive } from "@/lib/public-forms/analytics";
import { getAcquisitionSummary } from "@/lib/public-forms/analytics-queries";
import { getCrmDashboardData } from "@/lib/crm-dashboard/queries";
import { getDashboardOverview } from "@/lib/dashboard/queries";
import { listProductionTasks } from "@/lib/production/queries";
import { listContractsNeedingAttention } from "@/lib/contracts/queries";
import { listClientsOverdueForFollowUp } from "@/lib/clients/alignments";
import { getAggregatedMetricsForEntities } from "@/lib/meta-marketing/queries";
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { utcBounds } from "@/lib/utils/periods";
import { listGoals } from "@/lib/cockpit/goals";
import {
  goalProgress,
  lastMonths,
  resolvePeriod,
  sortAttention,
  syncStates,
} from "@/lib/cockpit/logic";
import type {
  AttentionItem,
  CockpitSnapshot,
  Goal,
  GoalMetric,
  Indicator,
  IndicatorStatus,
  Section,
  Unit,
} from "@/lib/cockpit/types";

const formatDay = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const PAGE_LIMIT = 1000; // acima disso o PostgREST pode truncar sem avisar
export const STALE_OPPORTUNITY_DAYS = 14;
const TRAFFIC_MAX_AGE_HOURS = 24;

type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

async function attempt<T>(label: string, work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    console.error(`cockpit: falha em ${label}`, error);
    return { ok: false, reason: error instanceof AppError ? error.message : "Falha ao consultar a fonte." };
  }
}

interface Meta {
  key: string;
  label: string;
  unit: Unit;
  definition: string;
  source: string;
  period: string;
  href?: string;
  currency?: string;
  higherIsBetter?: boolean;
}

function indicator(
  meta: Meta,
  result: Result<number | null>,
  now: string,
  extra: { status?: IndicatorStatus; reason?: string; previous?: Result<number | null>; updatedAt?: string | null } = {},
): Indicator {
  if (!result.ok || result.value === null || extra.status === "UNAVAILABLE") {
    const reason = !result.ok ? result.reason : (extra.reason ?? "Sem dados suficientes.");
    return { ...meta, value: null, status: "UNAVAILABLE", reason, updatedAt: null };
  }
  return {
    ...meta,
    value: result.value,
    status: extra.status ?? "OK",
    reason: extra.reason,
    previous: extra.previous?.ok ? extra.previous.value : undefined,
    updatedAt: extra.updatedAt === undefined ? now : extra.updatedAt,
  };
}

const denied = { ok: false as const, reason: "Seu papel não tem acesso a este módulo." };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts
type Db = any;

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar a fonte.", error);
  return (data ?? []) as T[];
}

// Valor de uma métrica de meta no intervalo, sempre pela função canônica.
async function measureGoal(goal: Goal, today: string, timezone: string, role: UserRole, db: Db, organizationId: string) {
  const to = goal.endsOn < today ? goal.endsOn : today;
  const period = { from: goal.startsOn, to };
  const finance = <T>(work: () => Promise<T>) =>
    can(role, "finance") ? attempt("meta", work) : Promise.resolve(denied);
  const byMetric: Record<GoalMetric, () => Promise<Result<number>>> = {
    MRR: () => finance(() => getMrr(to)),
    RECEIVED_REVENUE: () => finance(() => getReceivedRevenue(period)),
    CASH: () => finance(() => getCashBalance(to)),
    OPERATING_RESULT: () => finance(async () => (await getDre(period)).operatingResult),
    LEADS: () => attempt("meta leads", async () => (await getCrmDashboardData(period)).leadsReceived),
    NEW_CONTRACTS: () => finance(() => countNewContracts(db, organizationId, period)),
  };
  if (today < goal.startsOn) return { value: null, status: "OK" as const };
  const result = await byMetric[goal.metric]();
  if (!result.ok) return { value: null, status: "UNAVAILABLE" as const, reason: result.reason };
  // MRR de data passada usa o status atual dos contratos
  const partial = goal.metric === "MRR" && to < today;
  return {
    value: result.value,
    status: partial ? ("PARTIAL" as const) : ("OK" as const),
    reason: partial ? "MRR passado considera o status atual dos contratos." : undefined,
  };
}

// Contratos que começaram no período, fora renovações e minutas.
async function countNewContracts(db: Db, organizationId: string, period: { from: string; to: string }): Promise<number> {
  const { count, error } = await db
    .from("contracts")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .neq("status", "DRAFT")
    .is("renewed_from_contract_id", null)
    .gte("starts_at", period.from)
    .lte("starts_at", period.to);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao contar contratos.", error);
  return count ?? 0;
}

export async function getCockpitSnapshot(periodKey?: string, now: Date = new Date()): Promise<CockpitSnapshot> {
  const { organization, organizationId, profile } = await requireExecutive();
  const role = profile.role as UserRole;
  const timezone = organization.timezone;
  const today = dateInTimezone(timezone, now);
  const period = resolvePeriod(periodKey, today);
  const range = { from: period.from, to: period.to };
  const nowIso = now.toISOString();
  const db = (await createClient()) as Db;
  const eq = (table: string, columns: string) => db.from(table).select(columns).eq("organization_id", organizationId);

  const finance = <T>(label: string, work: () => Promise<T>): Promise<Result<T>> =>
    can(role, "finance") ? attempt(label, work) : Promise.resolve(denied);
  const commercial = <T>(label: string, work: () => Promise<T>): Promise<Result<T>> =>
    can(role, "crm") ? attempt(label, work) : Promise.resolve(denied);
  const map = <T>(result: Result<T>, pick: (value: T) => number | null): Result<number | null> =>
    result.ok ? { ok: true, value: pick(result.value) } : result;

  // ---------------- financeiro
  const [
    accounts, cash, received, receivedPrev, paid, paidPrev, competence, competencePrev,
    dre, drePrev, mrr, mrrPrev, otherMrr, recurringReceived, forecast, openReceivables, openPayables, overdueReceivables, overduePayables, uncategorized,
  ] = await Promise.all([
    finance("contas", () => rows<{ id: string }>(eq("financial_accounts", "id"))),
    finance("caixa", () => getCashBalance(today)),
    finance("recebido", () => getReceivedRevenue(range)),
    finance("recebido anterior", () => getReceivedRevenue(period.previous)),
    finance("pago", () => getPaidExpenses(range)),
    finance("pago anterior", () => getPaidExpenses(period.previous)),
    finance("competência", () => getCompetenceRevenue(range)),
    finance("competência anterior", () => getCompetenceRevenue(period.previous)),
    finance("dre", () => getDre(range)),
    finance("dre anterior", () => getDre(period.previous)),
    finance("mrr", () => getMrr(today)),
    finance("mrr anterior", () => getMrr(period.previous.to)),
    finance("recorrente não contratual", () => getNonContractMrr(today)),
    finance("recorrente recebida", () => getReceivedRecurringRevenue(range)),
    finance("projeção", () => getCashForecast()),
    finance("a receber", () => getOpenReceivables()),
    finance("a pagar", () => getOpenPayables()),
    finance("vencidos a receber", () => getOverdueReceivables(today)),
    finance("vencidos a pagar", () => getOverduePayables(today)),
    finance("sem categoria", () =>
      rows<{ id: string }>(
        eq("payables", "id").is("category_id", null).neq("status", "CANCELLED")
          .gte("competence_date", range.from).lte("competence_date", range.to),
      ),
    ),
  ]);

  const noAccounts = accounts.ok && accounts.value.length === 0;
  const unclassified =
    (dre.ok && dre.value.pendingClassificationRevenue > 0) || (uncategorized.ok && uncategorized.value.length > 0);
  const dreState = unclassified
    ? { status: "PARTIAL" as const, reason: "Há receitas ou despesas sem categoria no período; ficam fora do resultado." }
    : {};
  const money = (key: string, label: string, definition: string, source: string, href: string, per: string, higherIsBetter = true): Meta =>
    ({ key, label, unit: "money", currency: "BRL", definition, source, href, period: per, higherIsBetter });
  const periodText = `${period.from} a ${period.to}`;
  const asOf = `posição em ${today}`;

  const financial: Indicator[] = [
    indicator(money("cash", "Caixa disponível", "Saldo inicial + recebimentos − pagamentos não estornados.", "Contas financeiras", "/financeiro/contas", asOf), cash, nowIso,
      noAccounts ? { status: "UNAVAILABLE", reason: "Nenhuma conta financeira cadastrada." } : {}),
    indicator(money("received", "Receita recebida", "Recebimentos no período (caixa).", "Contas a receber", "/financeiro/receber", periodText), received, nowIso, { previous: receivedPrev }),
    indicator(money("competence", "Receita reconhecida", "Recebíveis por competência, não cancelados.", "Contas a receber", "/financeiro/receber", periodText), competence, nowIso, { previous: competencePrev }),
    indicator(money("mrr", "MRR", "Contratos recorrentes vigentes; renovação não soma em dobro; contas internas fora.", "Contratos", "/contratos", asOf), mrr, nowIso, { previous: mrrPrev }),
    indicator(money("otherMrr", "Recorrente não contratual", "Recorrências de receita vigentes, fora de contratos.", "Recorrências", "/financeiro/recorrencias", asOf), otherMrr, nowIso),
    indicator(money("recurringTotal", "Receita recorrente total", "MRR contratual + recorrente não contratual.", "Contratos e recorrências", "/financeiro", asOf),
      mrr.ok && otherMrr.ok ? { ok: true, value: sumMoney([mrr.value, otherMrr.value]) } : mrr.ok ? otherMrr : mrr, nowIso),
    indicator(money("recurringReceived", "Recorrente recebida", "Recebimentos no período de contratos recorrentes e recorrências.", "Contas a receber", "/financeiro/receber", periodText), recurringReceived, nowIso),
    ...[30, 90].map((days) =>
      indicator(money(`forecast${days}`, `Caixa projetado em ${days} dias`, "Saldo + previsto a receber − a pagar, sem vencidos a receber.", "Fluxo de caixa", "/financeiro/fluxo", asOf),
        map(forecast, (f) => projectHorizons(f.events, f.balance, f.today).horizons.find((h) => h.days === days)!.balance), nowIso,
        noAccounts ? { status: "UNAVAILABLE", reason: "Nenhuma conta financeira cadastrada." } : {}),
    ),
    indicator(money("operating", "Resultado operacional", "DRE gerencial por competência.", "DRE", "/financeiro", periodText), map(dre, (d) => d.operatingResult), nowIso,
      { ...dreState, previous: map(drePrev, (d) => d.operatingResult) }),
    {
      ...indicator({ key: "margin", label: "Margem operacional", unit: "percent", definition: "Resultado operacional ÷ receita líquida.", source: "DRE", period: periodText, href: "/financeiro" },
        map(dre, (d) => (d.netRevenue > 0 ? d.operatingResult / d.netRevenue : null)), nowIso, { ...dreState, reason: dreState.reason ?? (dre.ok && dre.value.netRevenue <= 0 ? "Sem receita líquida classificada no período." : undefined) }),
    },
    indicator(money("paid", "Despesas pagas", "Pagamentos no período (caixa).", "Contas a pagar", "/financeiro/pagar", periodText, false), paid, nowIso, { previous: paidPrev }),
    indicator(money("receivable", "A receber", "Saldo em aberto de todos os recebíveis.", "Contas a receber", "/financeiro/receber", asOf), openReceivables, nowIso),
    indicator(money("payable", "A pagar", "Saldo em aberto de todas as contas a pagar.", "Contas a pagar", "/financeiro/pagar", asOf, false), openPayables, nowIso),
    indicator(money("overdue", "Recebíveis vencidos", "Saldo em aberto com vencimento antes de hoje.", "Contas a receber", "/financeiro/receber", asOf, false), overdueReceivables, nowIso),
  ];

  const history = can(role, "finance")
    ? await Promise.all(
        lastMonths(today, 6).map(async ({ month, from, to }) => {
          const [r, p] = await Promise.all([
            attempt("histórico", () => getReceivedRevenue({ from, to })),
            attempt("histórico", () => getPaidExpenses({ from, to })),
          ]);
          return { month, received: r.ok ? r.value : null, paid: p.ok ? p.value : null };
        }),
      )
    : [];

  const portfolio = await finance("carteira", () => getPortfolio());

  // ---------------- comercial
  const bounds = utcBounds(range.from, range.to, timezone);
  const [crm, crmPrev, overview, newContracts, openLeads, lostHistory] = await Promise.all([
    commercial("crm", () => getCrmDashboardData(range)),
    commercial("crm anterior", () => getCrmDashboardData(period.previous)),
    attempt("visão geral", () => getDashboardOverview()),
    finance("contratos novos", () => countNewContracts(db, organizationId, range)),
    commercial("oportunidades abertas", () =>
      rows<{ id: string; name: string; created_at: string }>(
        db.from("leads").select("id, name, created_at, pipeline_stages!inner(stage_type)")
          .eq("organization_id", organizationId).eq("pipeline_stages.stage_type", "OPEN"),
      ),
    ),
    commercial("perdas", async () => {
      const stages = await rows<{ id: string }>(eq("pipeline_stages", "id").eq("stage_type", "LOST"));
      if (!stages.length) return [];
      return rows<{ lead_id: string; leads: { lost_reasons: { name: string } | null } | null }>(
        eq("lead_stage_history", "lead_id, leads(lost_reasons(name))")
          .in("to_stage_id", stages.map((s) => s.id))
          .gte("changed_at", bounds.fromIso)
          .lte("changed_at", bounds.toIso),
      );
    }),
  ]);

  const cutoff = utcBounds(addDays(today, -STALE_OPPORTUNITY_DAYS), today, timezone).fromIso;
  const idle = await commercial("oportunidades sem contato", async () => {
    if (!openLeads.ok) throw new AppError("DATABASE_ERROR", openLeads.reason);
    const candidates = openLeads.value.filter((l) => l.created_at < cutoff);
    if (openLeads.value.length >= PAGE_LIMIT) throw new AppError("DATABASE_ERROR", "Volume acima do limite de leitura.");
    if (!candidates.length) return [];
    const ids = candidates.map((l) => l.id);
    const [activities, moves] = await Promise.all([
      rows<{ lead_id: string }>(eq("lead_activities", "lead_id").gte("occurred_at", cutoff).in("lead_id", ids)),
      rows<{ lead_id: string }>(eq("lead_stage_history", "lead_id").gte("changed_at", cutoff).in("lead_id", ids)),
    ]);
    const touched = new Set([...activities, ...moves].map((r) => r.lead_id));
    return candidates.filter((l) => !touched.has(l.id));
  });

  const count = (key: string, label: string, definition: string, source: string, href: string, per = periodText, higherIsBetter = true): Meta =>
    ({ key, label, unit: "count", definition, source, href, period: per, higherIsBetter });
  const pipelinePartial =
    overview.ok && overview.value.openPipeline.count >= PAGE_LIMIT
      ? { status: "PARTIAL" as const, reason: "Volume acima do limite de leitura; total pode estar incompleto." }
      : {};

  const commercialIndicators: Indicator[] = [
    indicator(count("leads", "Leads recebidos", "Leads criados no período.", "CRM", "/crm"), map(crm, (c) => c.leadsReceived), nowIso, { previous: map(crmPrev, (c) => c.leadsReceived) }),
    indicator(count("open", "Oportunidades abertas", "Leads em etapa aberta.", "Pipeline", "/crm/pipeline", asOf), can(role, "crm") ? map(overview, (o) => o.openPipeline.count) : denied, nowIso, pipelinePartial),
    indicator(money("pipeline", "Pipeline", "Soma do valor estimado dos leads abertos (estimativa).", "Pipeline", "/crm/pipeline", asOf),
      can(role, "crm") ? map(overview, (o) => o.openPipeline.totalEstimatedValue) : denied, nowIso,
      { status: "PARTIAL", reason: "Valor estimado informado no lead; leads sem valor contam como zero." }),
    indicator(count("proposals", "Propostas registradas", "Propostas criadas no período (não há registro de envio).", "CRM", "/crm/pipeline"), map(crm, (c) => c.proposalsCount), nowIso, { previous: map(crmPrev, (c) => c.proposalsCount) }),
    indicator(count("deals", "Negócios fechados", "Negócios ganhos no período.", "CRM", "/crm/dashboard"), map(crm, (c) => c.dealsCount), nowIso, { previous: map(crmPrev, (c) => c.dealsCount) }),
    indicator(count("contracts", "Novos contratos", "Contratos iniciados no período, sem renovações e minutas.", "Contratos", "/contratos"), newContracts, nowIso),
    indicator({ ...money("newMrr", "MRR vendido", "Recorrência dos negócios fechados no período.", "CRM", "/crm/dashboard", periodText) }, map(crm, (c) => c.newMrr), nowIso, { previous: map(crmPrev, (c) => c.newMrr) }),
    indicator({ key: "conversion", label: "Conversão (coorte)", unit: "percent", definition: "Leads criados no período que já fecharam.", source: "CRM", period: periodText, href: "/crm/dashboard" },
      map(crm, (c) => c.cohortConversionRate), nowIso, { reason: crm.ok && crm.value.cohortConversionRate === null ? "Nenhum lead no período." : undefined }),
    indicator(count("idle", "Sem movimentação", `Leads abertos há ${STALE_OPPORTUNITY_DAYS}+ dias sem atividade ou mudança de etapa.`, "CRM", "/crm/pipeline", asOf, false), map(idle, (l) => l.length), nowIso),
  ];

  // ---------------- aquisição (mesmas funções do dashboard de Forms; nada recalculado aqui)
  const acq = await finance("aquisição", () => getAcquisitionSummary(range));
  const acqRow = acq.ok ? acq.value.total : null;
  const acqD = acqRow ? derive(acqRow) : null;
  const acqResult = (pick: (v: NonNullable<typeof acqRow>, d: NonNullable<typeof acqD>) => number | null): Result<number | null> =>
    !acq.ok ? acq : acqRow && acqD ? { ok: true, value: pick(acqRow, acqD) } : { ok: true, value: null };
  const acqMeta = (key: string, label: string, unit: Unit, definition: string, higherIsBetter = true): Meta =>
    ({ key, label, unit, definition, source: "Forms · Analytics", period: periodText, href: "/forms/analytics", higherIsBetter, ...(unit === "money" ? { currency: "BRL" } : {}) });
  const acquisitionIndicators: Indicator[] = [
    indicator(acqMeta("acqSpend", "Investimento (formulários)", "money", "Gasto das campanhas vinculadas às sessões de formulário.", false), acqResult((_, d) => d.spend), nowIso, { reason: acqD?.spendNote ?? "Sem campanha vinculada." }),
    indicator(acqMeta("acqQualified", "Leads qualificados", "count", "Sessões qualificadas no período."), acqResult((r) => r.qualified), nowIso),
    indicator(acqMeta("acqScheduled", "Reuniões agendadas", "count", "Leads com agendamento confirmado (não cancelado)."), acqResult((r) => r.scheduled), nowIso),
    indicator(acqMeta("acqAttended", "Reuniões realizadas", "count", "Agendamentos marcados como comparecimento."), acqResult((r) => r.attended), nowIso),
    indicator(acqMeta("acqWon", "Contratos conquistados", "count", "Negócios ganhos de leads vindos de formulários."), acqResult((r) => r.won), nowIso),
    indicator(acqMeta("acqMrr", "MRR adquirido", "money", "MRR dos negócios ganhos de leads de formulários."), acqResult((_, d) => d.mrr), nowIso, { reason: "Sem contratos no recorte." }),
    indicator(acqMeta("acqCac", "CAC de mídia", "money", "Investimento ÷ contratos conquistados (sem custo comercial).", false), acqResult((_, d) => d.cacMedia), nowIso, { reason: "Sem gasto vinculado ou sem contratos." }),
  ];
  const acquisitionNotes = acq.ok
    ? acq.value.byMacro.map((m) => `${m.key}: ${m.qualified} qualificado(s), ${m.scheduled} agendada(s), ${m.attended} realizada(s), ${m.won} contrato(s). Gasto por nicho indisponível (uma campanha pode atender vários nichos).`)
    : [];

  const lossCounts = new Map<string, number>();
  if (lostHistory.ok) {
    for (const row of lostHistory.value) {
      const reason = row.leads?.lost_reasons?.name ?? "Sem motivo registrado";
      lossCounts.set(reason, (lossCounts.get(reason) ?? 0) + 1);
    }
  }

  // ---------------- clientes
  const [clientRows, expiring, followUps, overdueClients] = await Promise.all([
    attempt("clientes", () => rows<{ id: string; status: string; is_internal: boolean }>(eq("clients", "id, status, is_internal"))),
    finance("contratos a vencer", () => listContractsNeedingAttention()),
    attempt("alinhamentos", () => listClientsOverdueForFollowUp()),
    // mesmo critério de "vencido" das métricas financeiras
    finance("clientes com vencidos", () =>
      rows<{ client_id: string }>(
        eq("receivables", "client_id").lt("due_date", today).in("status", ["PENDING", "PARTIALLY_PAID"]),
      ),
    ),
  ]);
  const clientPartial =
    clientRows.ok && clientRows.value.length >= PAGE_LIMIT
      ? { status: "PARTIAL" as const, reason: "Volume acima do limite de leitura." }
      : {};
  const clientIndicators: Indicator[] = [
    indicator(count("overdueClients", "Clientes com recebível vencido", "Clientes com ao menos um título vencido em aberto.", "Contas a receber", "/financeiro/receber", asOf, false), map(overdueClients, (r) => new Set(r.map((x) => x.client_id).filter(Boolean)).size), nowIso,
      overdueClients.ok && overdueClients.value.length >= PAGE_LIMIT ? { status: "PARTIAL", reason: "Volume acima do limite de leitura." } : {}),
    indicator(count("clients", "Clientes comerciais ativos", "Status ativo, sem contas internas.", "Clientes", "/clientes", asOf), map(clientRows, (c) => c.filter((x) => x.status === "ACTIVE" && !x.is_internal).length), nowIso, clientPartial),
    indicator(count("internal", "Contas internas", "Cadastros marcados como internos.", "Clientes", "/clientes", asOf), map(clientRows, (c) => c.filter((x) => x.is_internal).length), nowIso, clientPartial),
    indicator(count("expiring", "Contratos a encerrar", "Vencidos ainda ativos ou a vencer em 30 dias.", "Contratos", "/contratos", asOf, false), map(expiring, (c) => c.length), nowIso),
    indicator(count("followups", "Alinhamentos em atraso", "Frequência de acompanhamento configurada e vencida.", "Clientes", "/clientes", asOf, false), map(followUps, (c) => c.length), nowIso),
  ];

  // ---------------- produção
  const tasks = await attempt("produção", () => listProductionTasks());
  const openTasks = map(tasks, (t) => t.filter((x) => !x.isFinalStage).length);
  const pending = tasks.ok ? tasks.value.filter((t) => !t.isFinalStage) : [];
  const nextWeek = addDays(today, 7);
  const taskPartial = tasks.ok && tasks.value.length >= PAGE_LIMIT ? { status: "PARTIAL" as const, reason: "Volume acima do limite de leitura." } : {};
  const fromTasks = (pick: () => number): Result<number | null> => (openTasks.ok ? { ok: true, value: pick() } : openTasks);
  const overdueTasks = pending.filter((t) => t.productionDeadline && t.productionDeadline < today);
  const byStage = new Map<string, number>();
  for (const task of pending) byStage.set(task.stageName ?? "Sem etapa", (byStage.get(task.stageName ?? "Sem etapa") ?? 0) + 1);
  const bottleneck = [...byStage].sort((a, b) => b[1] - a[1])[0];
  const production: Indicator[] = [
    indicator(count("tasks", "Tarefas pendentes", "Fora da etapa final.", "Produção", "/producao/todas", asOf, false), openTasks, nowIso, taskPartial),
    indicator(count("late", "Atrasadas", "Prazo de produção antes de hoje.", "Produção", "/producao/todas", asOf, false), fromTasks(() => overdueTasks.length), nowIso, taskPartial),
    indicator(count("captures", "Captações em 7 dias", "Data de captação entre hoje e +7.", "Produção", "/producao/gravacoes", asOf), fromTasks(() => pending.filter((t) => t.captureDate && t.captureDate >= today && t.captureDate <= nextWeek).length), nowIso, taskPartial),
    indicator(count("deliveries", "Entregas em 7 dias", "Prazo de produção entre hoje e +7.", "Produção", "/producao/calendario", asOf), fromTasks(() => pending.filter((t) => t.productionDeadline && t.productionDeadline >= today && t.productionDeadline <= nextWeek).length), nowIso, taskPartial),
    indicator(count("approval", "Aguardando aprovação", "Conteúdos pendentes de aprovação.", "Produção", "/producao", asOf), { ok: false, reason: "As etapas não têm marcação formal de aprovação." }, nowIso),
  ];

  // ---------------- tráfego
  const adAccounts = await attempt("contas de anúncio", () =>
    rows<{ id: string; currency: string; last_synced_at: string | null }>(
      eq("ad_accounts", "id, currency, last_synced_at").not("client_id", "is", null).is("removed_at", null),
    ),
  );
  const alerts = await attempt("alertas de tráfego", () =>
    rows<{ type: string; severity: string; message: string; client_id: string; last_seen_at: string }>(
      eq("meta_marketing_alerts", "type, severity, message, client_id, last_seen_at").is("resolved_at", null),
    ),
  );
  // último relatório diário de performance (snapshot; o cockpit não recalcula)
  const performance = await attempt("performance de tráfego", () =>
    rows<{ report_date: string; data: ReportData }>(eq("performance_reports", "report_date, data").order("report_date", { ascending: false }).order("revision", { ascending: false }).limit(1)),
  );
  // mesmo prazo usado por performance e verba (parâmetro da organização)
  const trafficSettings = await attempt("parâmetros de tráfego", async () => loadSettings(await createClient(), organizationId));
  const maxAgeHours = trafficSettings.ok ? trafficSettings.value.maxDataAgeHours : TRAFFIC_MAX_AGE_HOURS;
  const staleAccounts = adAccounts.ok
    ? adAccounts.value.filter((a) => !a.last_synced_at || now.getTime() - Date.parse(a.last_synced_at) > maxAgeHours * 3_600_000)
    : [];
  const traffic: Indicator[] = [
    indicator(count("accounts", "Contas monitoradas", "Contas vinculadas a clientes.", "Meta", "/trafego-pago", asOf), map(adAccounts, (a) => a.length), nowIso),
    indicator(count("staleAccounts", "Contas desatualizadas", `Sem coleta há mais de ${maxAgeHours} h.`, "Meta", "/trafego-pago", asOf, false), adAccounts.ok ? { ok: true, value: staleAccounts.length } : adAccounts, nowIso),
    indicator(count("criticalAlerts", "Alertas críticos", "Alertas ativos de severidade crítica.", "Alertas", "/trafego-pago", asOf, false), map(alerts, (a) => a.filter((x) => x.severity === "CRITICAL").length), nowIso),
    indicator(count("budgetAlerts", "Desvios de orçamento", "Alertas ativos de verba ou ritmo.", "Alertas", "/trafego-pago", asOf, false), map(alerts, (a) => a.filter((x) => !["SYNC_FAILED", "COST_PER_RESULT_OVER_GOAL", "PERFORMANCE_CRITICAL", "SPEND_WITHOUT_RESULT", "LOW_BALANCE"].includes(x.type)).length), nowIso),
  ];
  // Investimento e conversões: uma linha por moeda, tipos nunca somados.
  if (adAccounts.ok && adAccounts.value.length) {
    for (const currency of [...new Set(adAccounts.value.map((a) => a.currency))].sort()) {
      const group = adAccounts.value.filter((a) => a.currency === currency);
      const metrics = await attempt("métricas de tráfego", () =>
        getAggregatedMetricsForEntities("AD_ACCOUNT", group.map((a) => a.id), { since: range.from, until: range.to }),
      );
      const stale = group.filter((a) => staleAccounts.includes(a));
      const state =
        stale.length === 0 ? {} : {
          status: (stale.length === group.length ? "STALE" : "PARTIAL") as IndicatorStatus,
          reason: `${stale.length} de ${group.length} conta(s) sem coleta recente.`,
        };
      const updatedAt = group.map((a) => a.last_synced_at).filter((v): v is string => !!v).sort()[0] ?? null;
      const sum = (field: "spend" | "leads" | "conversationsStarted" | "purchases") =>
        map(metrics, (m) => {
          // conta sem coleta no período volta com spend 0: isso é "sem dado", não zero
          const collected = [...m.values()].filter((v) => v.spend > 0 || v.impressions !== null || v.clicks !== null);
          const values = collected.map((v) => v[field]).filter((v): v is number => v !== null);
          return values.length ? values.reduce((a, b) => a + b, 0) : null;
        });
      const meta = (field: string, label: string, unit: Unit): Meta => ({
        key: `${field}-${currency}`, label: `${label} (${currency})`, unit, currency,
        definition: "Soma das contas da mesma moeda.", source: "Meta", period: periodText, href: "/trafego-pago",
      });
      traffic.push(
        indicator(meta("spend", "Investimento", "money"), sum("spend"), nowIso, { ...state, updatedAt }),
        indicator(meta("leads", "Leads do Meta", "count"), sum("leads"), nowIso, { ...state, updatedAt }),
        indicator(meta("conversations", "Conversas iniciadas", "count"), sum("conversationsStarted"), nowIso, { ...state, updatedAt }),
        indicator(meta("purchases", "Compras", "count"), sum("purchases"), nowIso, { ...state, updatedAt }),
      );
    }
  }

  // Verba das contas, calculada agora.
  const budget = await attempt("verba das contas", async () => budgetPortfolio(await loadPositions(await createClient(), organizationId, now)));
  if (budget.ok && adAccounts.ok && adAccounts.value.length) {
    const item = (key: string, label: string, definition: string, value: number) =>
      indicator(count(key, label, definition, "Verba das contas", "/trafego-pago", asOf, false), { ok: true, value }, nowIso);
    traffic.push(
      item("budget3", "Verba < 3 dias", "Contas com autonomia menor que 3 dias (inclui as esgotadas).", budget.value.under3.length),
      item("budget1", "Verba < 1 dia", "Contas com autonomia menor que 1 dia (inclui as esgotadas).", budget.value.under1.length),
      item("budgetEmpty", "Verba esgotada", "Saldo estimado ou limite de gastos zerado.", budget.value.depleted.length),
      item("budgetUnknown", "Sem saldo confiável", "Sem saldo informado ou com sincronização desatualizada.", budget.value.unreliable.length),
    );
  }

  // Carteira de tráfego segundo o último relatório; sem relatório, nada é exibido.
  const report = performance.ok ? performance.value[0] : undefined;
  if (report?.data?.summary) {
    const { summary, groups } = report.data;
    const at = `relatório de ${formatDay(report.report_date)}`;
    const item = (key: string, label: string, definition: string, value: number, higherIsBetter: boolean) =>
      indicator(count(key, label, definition, "Performance", "/trafego-pago/performance", at, higherIsBetter), { ok: true, value }, nowIso);
    traffic.push(
      item("perfMonitored", "Clientes monitorados", "Clientes com conta vinculada no relatório.", summary.monitored, true),
      item("perfAbove", "Acima do esperado", "Pior situação do cliente: acima.", summary.counts.ABOVE, true),
      item("perfWithin", "Dentro do esperado", "Pior situação do cliente: dentro.", summary.counts.WITHIN, true),
      item("perfBelow", "Abaixo do esperado", "Pior situação do cliente: abaixo.", summary.counts.BELOW, false),
      item("perfCritical", "Críticos", "Pior situação do cliente: crítico.", summary.counts.CRITICAL, false),
      item("perfNoResult", "Gasto sem resultado", "Modelos com investimento em 7 dias e zero resultado.", groups.filter((g) => g.spendWithoutResult).length, false),
    );
  }

  // ---------------- rotinas
  const jobs = await attempt("jobs", () => rows<NonNullable<Parameters<typeof syncStates>[0]>[number]>(db.rpc("cockpit_job_status")));
  const syncs = syncStates(jobs.ok ? jobs.value : null, now);

  // ---------------- metas
  const goalList = await attempt("metas", () => listGoals());
  const goals = goalList.ok
    ? await Promise.all(
        goalList.value.map(async (goal) =>
          goalProgress(goal, await measureGoal(goal, today, timezone, role, db, organizationId), today),
        ),
      )
    : null;

  const sections: Section[] = [
    { key: "finance", title: "Financeiro", href: "/financeiro", indicators: financial },
    { key: "commercial", title: "Comercial", href: "/crm/dashboard", indicators: commercialIndicators },
    { key: "acquisition", title: "Aquisição", href: "/forms/analytics", indicators: acquisitionIndicators, notes: acquisitionNotes },
    { key: "clients", title: "Clientes", href: "/clientes", indicators: clientIndicators },
    { key: "traffic", title: "Tráfego pago", href: "/trafego-pago", indicators: traffic },
    {
      key: "production", title: "Produção", href: "/producao", indicators: production,
      notes: bottleneck ? [`Maior fila: ${bottleneck[0]} (${bottleneck[1]} tarefa(s)).`] : [],
    },
  ];

  // ---------------- central de atenção (regras fixas)
  const attention: AttentionItem[] = [];
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (overdueReceivables.ok && overdueReceivables.value > 0) {
    attention.push({ priority: "CRITICAL", origin: "Financeiro", title: "Recebíveis vencidos", evidence: `${brl(overdueReceivables.value)} em aberto`, href: "/financeiro/receber" });
  }
  if (overduePayables.ok && overduePayables.value > 0) {
    attention.push({ priority: "HIGH", origin: "Financeiro", title: "Contas a pagar vencidas", evidence: `${brl(overduePayables.value)} em aberto`, href: "/financeiro/pagar" });
  }
  if (expiring.ok) {
    for (const contract of expiring.value) {
      const past = contract.attentionReason === "PAST_END_DATE";
      attention.push({ priority: past ? "HIGH" : "MEDIUM", origin: "Contratos", title: `${contract.client?.trade_name ?? "Cliente"}: ${contract.title}`, evidence: `${past ? "venceu" : "vence"} em ${formatDay(contract.ends_at ?? "")}`, href: `/contratos/${contract.id}` });
    }
  }
  if (overdueTasks.length) {
    attention.push({ priority: "HIGH", origin: "Produção", title: `${overdueTasks.length} tarefa(s) atrasada(s)`, evidence: `mais antiga com prazo ${formatDay(overdueTasks.map((t) => t.productionDeadline!).sort()[0])}`, href: "/producao/todas" });
  }
  if (idle.ok && idle.value.length) {
    attention.push({ priority: "MEDIUM", origin: "Comercial", title: `${idle.value.length} oportunidade(s) sem movimentação`, evidence: `há ${STALE_OPPORTUNITY_DAYS}+ dias, ex.: ${idle.value.slice(0, 3).map((l) => l.name).join(", ")}`, href: "/crm/pipeline" });
  }
  if (alerts.ok) {
    for (const alert of alerts.value) {
      attention.push({ priority: alert.severity === "CRITICAL" ? "CRITICAL" : alert.severity === "WARNING" ? "HIGH" : "MEDIUM", origin: "Tráfego", title: alert.message, evidence: `visto em ${formatDay(dateInTimezone(timezone, new Date(alert.last_seen_at)))}`, href: `/trafego-pago/${alert.client_id}` });
    }
  }
  for (const sync of syncs) {
    if (sync.status === "OK") continue;
    attention.push({ priority: sync.status === "PARTIAL" ? "CRITICAL" : "HIGH", origin: "Rotinas", title: sync.name, evidence: sync.detail, href: "#rotinas" });
  }
  const broken = sections.flatMap((s) => s.indicators).filter((i) => (i.status === "UNAVAILABLE" && i.key !== "approval") || i.status === "STALE");
  if (broken.length) {
    attention.push({ priority: "MEDIUM", origin: "Dados", title: `${broken.length} indicador(es) sem dado confiável`, evidence: broken.slice(0, 4).map((i) => i.label).join(", "), href: "#financeiro" });
  }

  return {
    generatedAt: nowIso,
    today,
    period: { from: period.from, to: period.to, label: period.label },
    sections,
    history,
    portfolio: portfolio.ok ? portfolio.value : null,
    lossReasons: [...lossCounts].map(([reason, n]) => ({ reason, count: n })).sort((a, b) => b.count - a.count),
    attention: sortAttention(attention),
    goals,
    syncs,
  };
}
