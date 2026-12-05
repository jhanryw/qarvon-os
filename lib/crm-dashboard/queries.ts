import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";

// Dashboard comercial (Fase 4, item 12). Definições de métrica vêm de
// docs/METRICS.md — nenhuma aproximação nova é inventada aqui sem nota
// explícita (CLAUDE.md §7). "Leads qualificados" (METRICS.md §3) fica de
// fora de propósito: exigiria decidir qual pipeline_stage é "a etapa
// qualificada", e pipeline_stages não tem esse flag formal (só
// OPEN/WON/LOST) — decidir por nome da etapa quebraria a garantia
// explícita do schema contra renomeação (ver comentário em
// 20260904001100_create_pipeline_stages.sql). Não implementado até existir
// um flag formal.

export interface CrmDashboardFilters {
  from: string; // YYYY-MM-DD, inclusive
  to: string; // YYYY-MM-DD, inclusive
}

export interface LeadsBySource {
  sourceId: string | null;
  sourceName: string;
  count: number;
}

export interface CrmDashboardData {
  leadsReceived: number;
  leadsBySource: LeadsBySource[];
  proposalsCount: number;
  dealsCount: number;
  lostCount: number;
  newMrr: number;
  averageTicket: number | null;
  // Conversão por coorte (METRICS.md §10, metodologia preferida): dos
  // leads CRIADOS no período, quantos já fecharam (WON) em qualquer
  // momento — não confundir com "fechamentos no período" acima (métrica
  // por evento, outra coisa).
  cohortConversionRate: number | null;
  // Receita recorrente contratada HOJE (não filtrada por período — é uma
  // foto do estado atual de client_services, não um fluxo do período).
  contractedMrr: number;
}

function toRangeBounds(filters: CrmDashboardFilters): { fromIso: string; toIso: string } {
  return {
    fromIso: `${filters.from}T00:00:00.000Z`,
    toIso: `${filters.to}T23:59:59.999Z`,
  };
}

interface ProposalsCountClient {
  from(table: "proposals"): {
    select(columns: string, opts: { count: "exact"; head: true }): {
      eq(column: string, value: string): {
        gte(column: string, value: string): {
          lte(column: string, value: string): Promise<{ count: number | null; error: { message: string } | null }>;
        };
      };
    };
  };
}

export async function getCrmDashboardData(filters: CrmDashboardFilters): Promise<CrmDashboardData> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const proposalsClient = supabase as unknown as ProposalsCountClient;
  const { fromIso, toIso } = toRangeBounds(filters);

  const [
    leadsResult,
    leadsBySourceResult,
    proposalsResult,
    dealsResult,
    lostHistoryResult,
    lostStagesResult,
    cohortLeadsResult,
    cohortDealsResult,
    contractedMrrResult,
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .gte("created_at", fromIso)
      .lte("created_at", toIso),
    supabase
      .from("leads")
      .select("lead_source_id, lead_sources(name)")
      .eq("organization_id", organizationId)
      .gte("created_at", fromIso)
      .lte("created_at", toIso),
    proposalsClient
      .from("proposals")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .gte("created_at", fromIso)
      .lte("created_at", toIso),
    supabase
      .from("deals")
      .select("mrr, tcv")
      .eq("organization_id", organizationId)
      .gte("closed_at", fromIso)
      .lte("closed_at", toIso),
    // Perdidos no período: via histórico (lead_stage_history), nunca pelo
    // estágio atual do lead (docs/METRICS.md §3/§11 — mesmo raciocínio) —
    // um lead reativado depois de LOST não deve inflar ou esconder a
    // contagem de quando ele entrou em LOST.
    supabase
      .from("lead_stage_history")
      .select("to_stage_id")
      .eq("organization_id", organizationId)
      .gte("changed_at", fromIso)
      .lte("changed_at", toIso),
    supabase
      .from("pipeline_stages")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("stage_type", "LOST"),
    supabase
      .from("leads")
      .select("id")
      .eq("organization_id", organizationId)
      .gte("created_at", fromIso)
      .lte("created_at", toIso),
    supabase
      .from("deals")
      .select("lead_id")
      .eq("organization_id", organizationId),
    supabase
      .from("client_services")
      .select("amount")
      .eq("organization_id", organizationId)
      .eq("active", true)
      .eq("billing_type", "RECURRING"),
  ]);

  for (const [label, result] of [
    ["leads", leadsResult],
    ["leads_by_source", leadsBySourceResult],
    ["proposals", proposalsResult],
    ["deals", dealsResult],
    ["lead_stage_history", lostHistoryResult],
    ["pipeline_stages", lostStagesResult],
    ["cohort_leads", cohortLeadsResult],
    ["cohort_deals", cohortDealsResult],
    ["contracted_mrr", contractedMrrResult],
  ] as const) {
    if (result.error) {
      logSupabaseError(`crmDashboard.getCrmDashboardData:${label}`, result.error);
      throw new AppError("DATABASE_ERROR", "Falha ao consultar o dashboard comercial.", result.error);
    }
  }

  const bySourceMap = new Map<string, LeadsBySource>();
  for (const row of leadsBySourceResult.data ?? []) {
    const source = row.lead_sources as { name: string } | null;
    const key = row.lead_source_id ?? "none";
    const existing = bySourceMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      bySourceMap.set(key, {
        sourceId: row.lead_source_id,
        sourceName: source?.name ?? "Sem origem",
        count: 1,
      });
    }
  }

  const lostStageIds = new Set((lostStagesResult.data ?? []).map((s) => s.id));
  const lostCount = (lostHistoryResult.data ?? []).filter((row) => lostStageIds.has(row.to_stage_id)).length;

  const deals = dealsResult.data ?? [];
  const newMrr = deals.reduce((sum, deal) => sum + (deal.mrr ?? 0), 0);
  // Ticket médio = (TCV + MRR somados de todos os fechamentos do período) /
  // quantidade de fechamentos — combina valor único e recorrente porque o
  // schema não tem uma coluna única "amount" (METRICS.md §9 assume uma);
  // explicitado aqui, não escondido atrás de um número "oficial".
  const averageTicket =
    deals.length === 0
      ? null
      : deals.reduce((sum, deal) => sum + (deal.mrr ?? 0) + (deal.tcv ?? 0), 0) / deals.length;

  const cohortLeadIds = new Set((cohortLeadsResult.data ?? []).map((l) => l.id));
  const cohortDealsCount = (cohortDealsResult.data ?? []).filter((d) => cohortLeadIds.has(d.lead_id)).length;
  const cohortConversionRate = cohortLeadIds.size === 0 ? null : cohortDealsCount / cohortLeadIds.size;

  const contractedMrr = (contractedMrrResult.data ?? []).reduce((sum, row) => sum + row.amount, 0);

  return {
    leadsReceived: leadsResult.count ?? 0,
    leadsBySource: Array.from(bySourceMap.values()).sort((a, b) => b.count - a.count),
    proposalsCount: proposalsResult.count ?? 0,
    dealsCount: deals.length,
    lostCount,
    newMrr,
    averageTicket,
    cohortConversionRate,
    contractedMrr,
  };
}
