import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";

// Visão geral (docs/DESIGN_SYSTEM.md / briefing de revisão visual):
// só agrega o que já é calculável corretamente com os dados existentes
// (CLAUDE.md §7) — investimento de mídia realizado e verba restante
// exigiriam juntar budget_period_accounts + ad_metrics_daily, ainda não
// construído (ver app/(app)/trafego-pago/page.tsx), por isso ficam fora
// desta visão geral em vez de aproximados.

export interface ClientsByService {
  serviceTypeId: string;
  serviceName: string;
  count: number;
}

export interface CurrencyTotal {
  currency: string;
  total: number;
}

export interface OpenPipelineSummary {
  count: number;
  totalEstimatedValue: number;
}

export interface DashboardOverview {
  activeClientsCount: number;
  clientsByService: ClientsByService[];
  connectedAdAccountsCount: number;
  plannedBudgetByCurrency: CurrencyTotal[];
  openPipeline: OpenPipelineSummary;
  activeTrafficAlertsCount: number;
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const [
    activeClientsResult,
    clientsByServiceResult,
    adAccountsResult,
    budgetPeriodsResult,
    openLeadsResult,
    alertsResult,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("status", "ACTIVE")
      .eq("is_internal", false),
    supabase
      .from("client_services")
      .select("service_type_id, service_types(name)")
      .eq("organization_id", organizationId)
      .eq("active", true),
    supabase
      .from("ad_accounts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .not("client_id", "is", null),
    supabase
      .from("budget_periods")
      .select("currency, planned_amount")
      .eq("organization_id", organizationId)
      .eq("status", "ACTIVE"),
    supabase
      .from("leads")
      .select("estimated_value, pipeline_stages!inner(stage_type)")
      .eq("organization_id", organizationId)
      .eq("pipeline_stages.stage_type", "OPEN"),
    supabase
      .from("meta_marketing_alerts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .is("resolved_at", null),
  ]);

  for (const [label, result] of [
    ["clients", activeClientsResult],
    ["client_services", clientsByServiceResult],
    ["ad_accounts", adAccountsResult],
    ["budget_periods", budgetPeriodsResult],
    ["leads", openLeadsResult],
    ["meta_marketing_alerts", alertsResult],
  ] as const) {
    if (result.error) {
      logSupabaseError(`dashboard.getDashboardOverview:${label}`, result.error);
      throw new AppError(
        "DATABASE_ERROR",
        "Falha ao consultar dados da visão geral.",
        result.error,
      );
    }
  }

  const clientsByServiceMap = new Map<string, ClientsByService>();
  for (const row of clientsByServiceResult.data ?? []) {
    const serviceType = row.service_types as { name: string } | null;
    if (!serviceType) continue;
    const existing = clientsByServiceMap.get(row.service_type_id);
    if (existing) {
      existing.count += 1;
    } else {
      clientsByServiceMap.set(row.service_type_id, {
        serviceTypeId: row.service_type_id,
        serviceName: serviceType.name,
        count: 1,
      });
    }
  }

  const plannedBudgetMap = new Map<string, number>();
  for (const row of budgetPeriodsResult.data ?? []) {
    plannedBudgetMap.set(
      row.currency,
      (plannedBudgetMap.get(row.currency) ?? 0) + row.planned_amount,
    );
  }

  const openLeadsRows = openLeadsResult.data ?? [];

  return {
    activeClientsCount: activeClientsResult.count ?? 0,
    clientsByService: Array.from(clientsByServiceMap.values()).sort((a, b) =>
      a.serviceName.localeCompare(b.serviceName),
    ),
    connectedAdAccountsCount: adAccountsResult.count ?? 0,
    plannedBudgetByCurrency: Array.from(plannedBudgetMap.entries())
      .map(([currency, total]) => ({ currency, total }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    openPipeline: {
      count: openLeadsRows.length,
      totalEstimatedValue: openLeadsRows.reduce(
        (sum, row) => sum + (row.estimated_value ?? 0),
        0,
      ),
    },
    activeTrafficAlertsCount: alertsResult.count ?? 0,
  };
}
