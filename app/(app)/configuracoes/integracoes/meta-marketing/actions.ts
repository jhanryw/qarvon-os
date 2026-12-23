"use server";

import { requirePermission } from "@/lib/auth/require-permission";
import { z } from "zod";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, type AppErrorCode } from "@/lib/errors";
import {
  getMetaMarketingClientForOrganization,
  upsertMetaMarketingIntegrationSettings,
  type MetaMarketingIntegrationSettings,
} from "@/lib/meta-marketing/integration";
import { normalizeAdAccount } from "@/lib/meta-marketing/normalize";
import {
  importDiscoveredAdAccounts,
  linkAdAccountToClient,
  unlinkAdAccountFromClient,
  setAdAccountAutoSyncEnabled,
  removeAdAccountLocally,
  deleteAdAccountMetrics,
} from "@/lib/meta-marketing/mutations";
import { after } from "next/server";
import { enqueueSync, processOpenSyncRuns, requestManualSync } from "@/lib/meta-marketing/sync";
import { listSyncStatuses, type AccountSyncStatus } from "@/lib/meta-marketing/sync-status-queries";
import type { AdAccount, } from "@/lib/meta-marketing/types";

interface ActionResult<T = undefined> {
  success: boolean;
  message?: string;
  data?: T;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "NO_ACCESS":
      return "Só administradores podem configurar integrações.";
    case "META_NOT_CONFIGURED":
      return "A integração com a Meta Marketing API não está ativa ou o token não está configurado.";
    case "META_AUTH_ERROR":
      return "O token da Meta foi rejeitado (expirado ou inválido). Gere um novo token e salve novamente.";
    case "META_PERMISSION_ERROR":
      return "O token não tem permissão para acessar este recurso na Meta.";
    case "META_RATE_LIMITED":
      return "A Meta limitou as requisições (rate limit). Tente novamente em alguns minutos.";
    case "META_API_ERROR":
      return "A Meta Marketing API retornou um erro. Tente novamente.";
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    case "NOT_FOUND":
      return "Registro não encontrado.";
    case "CONFIGURATION_ERROR":
      return "Configuração do ambiente incompleta para esta integração. Verifique as variáveis necessárias no EasyPanel.";
    case "ENCRYPTION_ERROR":
      return "Falha ao proteger/decifrar o token no banco de dados. Verifique a chave de criptografia configurada.";
    case "SYNC_ALREADY_RUNNING":
      return "Já existe uma sincronização em andamento para esta conta. Aguarde a conclusão antes de tentar novamente.";
    case "DATABASE_ERROR":
      // Antes desta correção caía no default totalmente genérico — etapa
      // 2 do pedido do proprietário pede explicitamente para nunca deixar
      // um erro de persistência indistinguível de "nada aconteceu".
      return "Falha ao salvar/consultar dados desta integração no banco de dados.";
    case "HAS_DEPENDENCIES":
      return "Esta operação não pode ser concluída porque há registros dependentes.";
    default:
      return "Não foi possível completar a operação. Tente novamente.";
  }
}

// AppError.correlationId (quando presente) é anexado em entre parênteses
// para o proprietário poder cruzar a mensagem exibida na UI com a linha
// `[meta-marketing:error]` correspondente nos logs do servidor — nunca
// expõe código/SQL/segredo, só o identificador curto.
function mapError<T>(error: unknown, logLabel: string): ActionResult<T> {
  if (error instanceof z.ZodError) {
    return { success: false, message: error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (error instanceof AppError) {
    const base = friendlyMessage(error.code);
    const message = error.correlationId ? `${base} (ref: ${error.correlationId})` : base;
    return { success: false, message };
  }
  console.error(`${logLabel}: erro inesperado`, error);
  return { success: false, message: "Não foi possível completar a operação. Tente novamente." };
}

export async function upsertMetaMarketingSettingsAction(
  input: unknown,
): Promise<ActionResult<MetaMarketingIntegrationSettings>> {
  try {
    await requirePermission("traffic.write");
    const settings = await upsertMetaMarketingIntegrationSettings(input);
    return { success: true, data: settings };
  } catch (error) {
    return mapError(error, "upsertMetaMarketingSettingsAction");
  }
}

// Busca contas disponíveis na Meta (client real) e importa (upsert) as
// que ainda não existem localmente — não vincula a nenhum cliente
// (docs/specs/03-meta-marketing.md §10, ação explícita e separada do
// admin). Nunca sincroniza métricas aqui: só descobre/lista contas.
export async function discoverAdAccountsAction(): Promise<ActionResult<{ discoveredCount: number }>> {
  try {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    const client = await getMetaMarketingClientForOrganization(organizationId);
    const raw = await client.listAdAccounts();
    const normalized = raw.map(normalizeAdAccount);
    await importDiscoveredAdAccounts(normalized);
    return { success: true, data: { discoveredCount: normalized.length } };
  } catch (error) {
    return mapError(error, "discoverAdAccountsAction");
  }
}

export async function linkAdAccountToClientAction(
  input: unknown,
): Promise<ActionResult<AdAccount>> {
  try {
    await requirePermission("traffic.write");
    const data = await linkAdAccountToClient(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "linkAdAccountToClientAction");
  }
}

export async function unlinkAdAccountFromClientAction(
  adAccountId: string,
): Promise<ActionResult<AdAccount>> {
  try {
    await requirePermission("traffic.write");
    const data = await unlinkAdAccountFromClient(adAccountId);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "unlinkAdAccountFromClientAction");
  }
}

// Começa logo após a resposta; se o processo cair, o job e o processo interno retomam do último lote gravado.
function startInBackground(adAccountId: string) {
  after(async () => {
    try { await processOpenSyncRuns({ adAccountId }); } catch (e) { console.error("sync em segundo plano falhou", e instanceof Error ? e.message : "erro"); }
  });
}

export async function triggerManualSyncAction(adAccountId: string): Promise<ActionResult<{ requested: true }>> {
  try {
    await requirePermission("traffic.write");
    // Solicitação e trabalho ficam gravados antes da resposta. A interface não espera a Meta.
    const context = await requestManualSync(adAccountId);
    await enqueueSync(adAccountId, "INCREMENTAL", context, { retryNow: true });
    startInBackground(adAccountId);
    return { success: true, data: { requested: true } };
  } catch (error) {
    return mapError(error, "triggerManualSyncAction");
  }
}

/** Registra a importação histórica; ela avança em lotes no servidor, sem depender desta tela. */
export async function runHistoricalImportAction(adAccountId: string, options: { months?: number } = {}): Promise<ActionResult<{ requested: true }>> {
  try {
    await requirePermission("traffic.write");
    const months = z.number().int().min(1).max(37).default(12).parse(options.months);
    await enqueueSync(adAccountId, "HISTORICAL", undefined, { months, retryNow: true });
    startInBackground(adAccountId);
    return { success: true, data: { requested: true } };
  } catch (error) {
    return mapError(error, "runHistoricalImportAction");
  }
}

export async function getSyncStatusesAction(): Promise<ActionResult<Record<string, AccountSyncStatus>>> {
  try {
    await requirePermission("traffic.write");
    return { success: true, data: await listSyncStatuses() };
  } catch (error) {
    return mapError(error, "getSyncStatusesAction");
  }
}

// --- Ações administrativas (Etapa 4 do briefing) -----------------------

export async function setAdAccountAutoSyncEnabledAction(
  adAccountId: string,
  autoSyncEnabled: boolean,
): Promise<ActionResult<AdAccount>> {
  try {
    await requirePermission("traffic.write");
    const data = await setAdAccountAutoSyncEnabled({ adAccountId, autoSyncEnabled });
    return { success: true, data };
  } catch (error) {
    return mapError(error, "setAdAccountAutoSyncEnabledAction");
  }
}

export async function removeAdAccountLocallyAction(adAccountId: string): Promise<ActionResult<AdAccount>> {
  try {
    await requirePermission("traffic.write");
    const data = await removeAdAccountLocally({ adAccountId });
    return { success: true, data };
  } catch (error) {
    return mapError(error, "removeAdAccountLocallyAction");
  }
}

export async function deleteAdAccountMetricsAction(
  adAccountId: string,
): Promise<ActionResult<{ adAccountId: string }>> {
  try {
    await requirePermission("traffic.write");
    const data = await deleteAdAccountMetrics({ adAccountId });
    return { success: true, data };
  } catch (error) {
    return mapError(error, "deleteAdAccountMetricsAction");
  }
}
