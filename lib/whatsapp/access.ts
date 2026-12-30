import "server-only";
import { requirePermission } from "@/lib/auth/require-permission";
import type { TenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { readWhatsAppConfig, type WhatsAppConfig } from "@/lib/whatsapp/config";

// ADMIN e, além disso, da organização dona da conexão: as credenciais de ambiente são globais, então sem
// WHATSAPP_ORGANIZATION_ID ninguém usa o módulo (falha fechada).
export async function requireWhatsAppAccess(): Promise<TenantContext & { config: WhatsAppConfig }> {
  const context = await requirePermission("whatsapp.manage");
  const config = readWhatsAppConfig();
  if (!config.organizationId || config.organizationId !== context.organizationId) {
    throw new AppError("FORBIDDEN", "O WhatsApp não está habilitado para esta organização.");
  }
  return { ...context, config };
}
