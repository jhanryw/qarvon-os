import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import {
  addBudgetAdjustmentSchema,
  closeBudgetPeriodSchema,
  createBudgetPeriodSchema,
  createOptimizationLogSchema,
  linkAdAccountSchema,
  updateOptimizationLogNotesSchema,
  setAdAccountAutoSyncEnabledSchema,
  removeAdAccountLocallySchema,
  deleteAdAccountMetricsSchema,
  saveReportTemplateSchema,
  deleteReportTemplateSchema,
} from "@/lib/meta-marketing/schemas";
import type { AdAccount, BudgetPeriod } from "@/lib/meta-marketing/types";
import type { OptimizationLog, ReportTemplate } from "@/lib/meta-marketing/queries";
import type { Json } from "@/types/database";
import type { Alert } from "@/lib/meta-marketing/alerts";
import { createCorrelationId, logMetaMarketingFailure } from "@/lib/meta-marketing/observability";

// Mesmo helper de lib/meta-marketing/sync.ts (duplicado deliberadamente —
// os dois módulos não compartilham um "core" comum hoje e introduzir essa
// abstração agora seria além do necessário para esta correção,
// CLAUDE.md §3) — toda falha de persistência deste módulo passa por aqui
// para sempre carregar correlationId + log estruturado (etapa 2 do
// pedido do proprietário).
function dbFail(operation: string, message: string, cause: unknown): never {
  const correlationId = createCorrelationId();
  const pgCode = (cause as { code?: string } | null)?.code ?? null;
  logMetaMarketingFailure({
    correlationId,
    stage: "persistence",
    operation,
    category: "persistence",
    pgCode,
    rawMessage: (cause as { message?: string } | null)?.message ?? String(cause),
    cause,
  });
  throw new AppError("DATABASE_ERROR", message, cause, correlationId);
}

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
    dbFail("linkAdAccountToClient", "Falha ao validar cliente.", clientError);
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
    dbFail("linkAdAccountToClient", "Falha ao vincular conta de anúncio ao cliente.", error);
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
    dbFail("unlinkAdAccountFromClient", "Falha ao desvincular conta de anúncio.", error);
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
    // Rediscovery "desfaz" uma remoção local automaticamente: uma conta
    // removida (removed_at setado por removeAdAccountLocally) que ainda
    // é acessível pelo token reaparece aqui — comportamento documentado
    // explicitamente para o admin (briefing Etapa 4: "pode ser
    // descoberta novamente"), nunca silencioso (aviso na UI de descoberta).
    removed_at: null,
  }));

  // ignoreDuplicates: false (mudou de true) — sem isso, o campo
  // removed_at acima nunca seria aplicado a uma conta já existente
  // (upsert com ignoreDuplicates:true não atualiza a linha em conflito).
  // Efeito colateral aceito: name/currency/timezone/status também são
  // sempre atualizados a cada descoberta, refletindo o estado atual na
  // Meta (desejável — nunca há edição manual desses campos na UI).
  const { error } = await supabase
    .from("ad_accounts")
    .upsert(rows, { onConflict: "organization_id,meta_account_id", ignoreDuplicates: false });

  if (error) {
    dbFail("importDiscoveredAdAccounts", "Falha ao importar contas de anúncio descobertas.", error);
  }
}

// --- Ações administrativas de contas de anúncio (Etapa 4 do briefing) --

// Liga/desliga só a varredura AGENDADA (listAdAccountsDueForSync/
// listAllAdAccountsDueForSync) — sincronização manual
// (triggerManualSyncAction) continua disponível sempre, mesmo desativada.
export async function setAdAccountAutoSyncEnabled(input: unknown): Promise<AdAccount> {
  const parsed = setAdAccountAutoSyncEnabledSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .update({ auto_sync_enabled: parsed.autoSyncEnabled })
    .eq("id", parsed.adAccountId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    dbFail("setAdAccountAutoSyncEnabled", "Falha ao atualizar sincronização automática da conta.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

// Remoção local (soft delete) — nunca exclui a conta/campanhas/ativos na
// Meta (integração é só leitura), nunca apaga métricas/campanhas/
// conjuntos/anúncios já sincronizados (histórico preservado, CLAUDE.md
// §6). Desvincula do cliente e desativa a sincronização automática
// (não há por que continuar sincronizando uma conta removida), para que
// o estado fique consistente mesmo que a UI não force isso. Pode ser
// "desfeita" automaticamente por rediscovery — ver importDiscoveredAdAccounts.
export async function removeAdAccountLocally(input: unknown): Promise<AdAccount> {
  const parsed = removeAdAccountLocallySchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("ad_accounts")
    .update({ removed_at: new Date().toISOString(), client_id: null, auto_sync_enabled: false })
    .eq("id", parsed.adAccountId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    dbFail("removeAdAccountLocally", "Falha ao remover conta de anúncio localmente.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }
  return data;
}

// Exclui só as métricas diárias importadas (ad_metrics_daily) desta
// conta — nunca o token, nunca campaigns/ad_sets/ads (mantidos para que
// o histórico de hierarquia continue navegável; uma nova sincronização
// os atualiza normalmente), nunca outras contas. Usa createAdminClient()
// porque ad_metrics_daily só tem policy de SELECT para "authenticated"
// (mesmo motivo documentado em lib/meta-marketing/sync.ts) — o DELETE
// com client de sessão seria rejeitado pelo RLS real.
export async function deleteAdAccountMetrics(input: unknown): Promise<{ adAccountId: string }> {
  const parsed = deleteAdAccountMetricsSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const admin = createAdminClient();

  const { data: account, error: accountError } = await admin
    .from("ad_accounts")
    .select("id")
    .eq("id", parsed.adAccountId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (accountError) {
    dbFail("deleteAdAccountMetrics", "Falha ao validar conta de anúncio.", accountError);
  }
  if (!account) {
    throw new AppError("NOT_FOUND", "Conta de anúncio não encontrada.");
  }

  const { error } = await admin
    .from("ad_metrics_daily")
    .delete()
    .eq("organization_id", organizationId)
    .eq("ad_account_id", parsed.adAccountId);

  if (error) {
    dbFail("deleteAdAccountMetrics", "Falha ao excluir métricas importadas.", error);
  }

  // last_synced_at some junto — sem isso a UI continuaria mostrando a
  // data da última sincronização mesmo sem nenhuma métrica importada,
  // o que confundiria o estado real da conta.
  const { error: touchError } = await admin
    .from("ad_accounts")
    .update({ last_synced_at: null })
    .eq("id", parsed.adAccountId)
    .eq("organization_id", organizationId);
  if (touchError) {
    dbFail("deleteAdAccountMetrics", "Métricas excluídas, mas falha ao limpar a data da última sincronização.", touchError);
  }

  return { adAccountId: parsed.adAccountId };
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
    dbFail("createOptimizationLog", "Falha ao validar cliente.", clientError);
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
    dbFail("createOptimizationLog", "Falha ao registrar otimização.", error);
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
    dbFail("updateOptimizationLogNotes", "Falha ao atualizar observações.", error);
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

// Cria ou atualiza (quando `id` é informado) um modelo de relatório
// (ETAPA 4). "Definir como padrão" desmarca qualquer outro padrão DA
// MESMA conta antes de marcar este — em duas instruções (não um upsert
// único) porque o índice único parcial report_templates_one_default_per_account
// rejeitaria a transição direta se a linha antiga ainda estivesse
// marcada como padrão no momento do insert/update da nova.
export async function saveReportTemplate(input: unknown): Promise<ReportTemplate> {
  const parsed = saveReportTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  if (parsed.isDefault && parsed.adAccountId) {
    const { error: clearError } = await supabase
      .from("report_templates")
      .update({ is_default: false })
      .eq("organization_id", organizationId)
      .eq("ad_account_id", parsed.adAccountId)
      .eq("is_default", true);
    if (clearError) {
      dbFail("saveReportTemplate", "Falha ao atualizar modelo padrão anterior.", clearError);
    }
  }

  const row = {
    organization_id: organizationId,
    ad_account_id: parsed.adAccountId,
    name: parsed.name,
    config: parsed.config as Json,
    is_default: parsed.isDefault,
  };

  const query = parsed.id
    ? supabase.from("report_templates").update(row).eq("id", parsed.id).eq("organization_id", organizationId)
    : supabase.from("report_templates").insert(row);

  const { data, error } = await query.select("*").maybeSingle();

  if (error) {
    dbFail("saveReportTemplate", "Falha ao salvar modelo de relatório.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Modelo de relatório não encontrado.");
  }
  return data as ReportTemplate;
}

export async function deleteReportTemplate(input: unknown): Promise<void> {
  const parsed = deleteReportTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { error } = await supabase
    .from("report_templates")
    .delete()
    .eq("id", parsed.reportTemplateId)
    .eq("organization_id", organizationId);

  if (error) {
    dbFail("deleteReportTemplate", "Falha ao excluir modelo de relatório.", error);
  }
}
