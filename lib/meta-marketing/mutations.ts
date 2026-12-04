import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import {
  addBudgetAdjustmentSchema,
  closeBudgetPeriodSchema,
  createBudgetPeriodSchema,
  createOptimizationLogSchema,
  linkAdAccountSchema,
  updateOptimizationLogNotesSchema,
} from "@/lib/meta-marketing/schemas";
import type { AdAccount, BudgetPeriod } from "@/lib/meta-marketing/types";
import type { OptimizationLog } from "@/lib/meta-marketing/queries";
import type { Alert } from "@/lib/meta-marketing/alerts";

// INSERT direto (não RPC): é um UPDATE de uma única tabela, sem invariante
// cruzando outras tabelas — mesmo critério de lib/clients/mutations.ts
// (RPC só quando há transação de verdade a proteger).
export async function linkAdAccountToClient(input: unknown): Promise<AdAccount> {
  const parsed = linkAdAccountSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", parsed.clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (clientError) {
    throw new AppError("DATABASE_ERROR", "Falha ao validar cliente.", clientError);
  }
  if (!client) {
    throw new AppError("VALIDATION_ERROR", "Cliente inválido para esta organização.");
  }

  const { data, error } = await supabase
    .from("ad_accounts")
    .update({ client_id: parsed.clientId })
    .eq("id", parsed.adAccountId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao vincular conta de anúncio ao cliente.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

// Desvincular nunca apaga ad_metrics_daily/campaigns/ad_sets/ads já
// sincronizados (docs/DECISIONS.md Etapa D continuação, item 9) — só o
// vínculo com o cliente é removido.
export async function unlinkAdAccountFromClient(adAccountId: string): Promise<AdAccount> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .update({ client_id: null })
    .eq("id", adAccountId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao desvincular conta de anúncio.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

// Importa (upsert) as contas de anúncio retornadas pela Meta que ainda
// não existem localmente — não vincula a nenhum cliente (fica para
// linkAdAccountToClient, ação explícita do admin).
export async function importDiscoveredAdAccounts(
  discovered: { metaAccountId: string; name: string; currency: string; timezone: string; status: string }[],
): Promise<void> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  if (discovered.length === 0) return;

  const rows = discovered.map((account) => ({
    organization_id: organizationId,
    meta_account_id: account.metaAccountId,
    name: account.name,
    currency: account.currency,
    timezone: account.timezone,
    status: account.status,
  }));

  const { error } = await supabase
    .from("ad_accounts")
    .upsert(rows, { onConflict: "organization_id,meta_account_id", ignoreDuplicates: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao importar contas de anúncio descobertas.", error);
  }
}

// --- Verba (RPC — ver supabase/migrations/20261204110200, justificativa
// de usar RPC em vez de INSERT direto no cabeçalho daquela migration) ---

export async function createBudgetPeriod(input: unknown): Promise<BudgetPeriod> {
  const parsed = createBudgetPeriodSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("create_budget_period", {
    p_client_id: parsed.clientId,
    p_ad_account_ids: parsed.adAccountIds,
    p_starts_at: parsed.startsAt,
    p_ends_at: parsed.endsAt,
    p_planned_amount: parsed.plannedAmount,
  });

  if (error) {
    throw mapQarvonError(error, "Falha ao criar período de verba.");
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar período de verba.");
  }
  return data;
}

export async function addBudgetPeriodAdjustment(input: unknown): Promise<BudgetPeriod> {
  const parsed = addBudgetAdjustmentSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("add_budget_period_adjustment", {
    p_budget_period_id: parsed.budgetPeriodId,
    p_amount: parsed.amount,
  });

  if (error) {
    throw mapQarvonError(error, "Falha ao registrar aporte de verba.");
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar aporte de verba.");
  }
  return data;
}

export async function closeBudgetPeriod(input: unknown): Promise<BudgetPeriod> {
  const parsed = closeBudgetPeriodSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("close_budget_period", {
    p_budget_period_id: parsed.budgetPeriodId,
  });

  if (error) {
    throw mapQarvonError(error, "Falha ao encerrar período de verba.");
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao encerrar período de verba.");
  }
  return data;
}

// --- Histórico de otimizações (docs/specs/03-meta-marketing.md §9) -----
// INSERT direto (não RPC): tabela única, sem invariante cruzando outras
// tabelas a proteger atomicamente (mesmo critério de lib/clients/mutations.ts).

export async function createOptimizationLog(input: unknown): Promise<OptimizationLog> {
  const parsed = createOptimizationLogSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", parsed.clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (clientError) {
    throw new AppError("DATABASE_ERROR", "Falha ao validar cliente.", clientError);
  }
  if (!client) {
    throw new AppError("VALIDATION_ERROR", "Cliente inválido para esta organização.");
  }

  const { data, error } = await supabase
    .from("optimization_logs")
    .insert({
      organization_id: organizationId,
      client_id: parsed.clientId,
      campaign_id: parsed.campaignId ?? null,
      responsible_profile_id: profile.id,
      occurred_at: parsed.occurredAt,
      change_description: parsed.changeDescription,
      reason: parsed.reason ?? null,
      expected_result: parsed.expectedResult ?? null,
      notes: parsed.notes ?? null,
    })
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar otimização.", error);
  }
  return data;
}

// "Observações posteriores" (docs/specs/03-meta-marketing.md §9) — o
// único campo editável depois do registro inicial, para anotar o
// resultado observado sem reescrever a descrição original da alteração.
export async function updateOptimizationLogNotes(input: unknown): Promise<OptimizationLog> {
  const parsed = updateOptimizationLogNotesSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("optimization_logs")
    .update({ notes: parsed.notes })
    .eq("id", parsed.optimizationLogId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar observações.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Registro de otimização não encontrado.");
  }
  return data;
}

// Persistência/dedup de alertas entre execuções (docs/specs/03-meta-marketing.md
// §8 — "evitar duplicidade/excesso de notificação"). A RPC decide
// atomicamente o que é uma ocorrência nova e o que já estava ativa, e
// resolve (resolved_at) qualquer alerta anteriormente ativo que não está
// mais nesta lista — nunca um upsert feito do client, que não conseguiria
// expressar "resolve todo o resto" sem uma corrida entre duas chamadas.
export async function recordMetaMarketingAlerts(clientId: string, alerts: Alert[]): Promise<void> {
  const supabase = await createSupabaseClient();

  const { error } = await supabase.rpc("record_meta_marketing_alerts", {
    p_client_id: clientId,
    p_alerts: alerts.map((alert) => ({
      type: alert.type,
      context_key: alert.contextKey,
      severity: alert.severity,
      message: alert.message,
    })),
  });

  if (error) {
    throw mapQarvonError(error, "Falha ao persistir alertas.");
  }
}
