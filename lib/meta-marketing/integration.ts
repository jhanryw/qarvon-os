import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import { metaMarketingIntegrationSettingsSchema } from "@/lib/meta-marketing/schemas";
import { MetaMarketingClient } from "@/lib/meta-marketing/client";

export interface MetaMarketingIntegrationSettings {
  apiVersion: string;
  active: boolean;
  hasAccessToken: boolean;
}

// Mesmo padrão de lib/integrations/meta/queries.ts (Conversions API):
// nunca retorna o token, só has_access_token (derivado pela RPC).
export async function getMetaMarketingIntegrationSettings(): Promise<MetaMarketingIntegrationSettings> {
  await getTenantContext();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_meta_marketing_integration_settings");
  if (error) {
    throw mapQarvonError(error, "Falha ao consultar configuração da Meta Marketing API.");
  }
  const row = data?.[0];
  if (!row) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar configuração da Meta Marketing API.");
  }
  return { apiVersion: row.api_version, active: row.active, hasAccessToken: row.has_access_token };
}

export async function upsertMetaMarketingIntegrationSettings(
  input: unknown,
): Promise<MetaMarketingIntegrationSettings> {
  const parsed = metaMarketingIntegrationSettingsSchema.parse(input);
  const supabase = await createClient();

  if (parsed.accessToken != null && !process.env.META_TOKEN_ENCRYPTION_KEY) {
    throw new AppError(
      "DATABASE_ERROR",
      "META_TOKEN_ENCRYPTION_KEY não configurado neste ambiente — não é possível salvar um novo token com segurança.",
    );
  }

  const { data, error } = await supabase.rpc("upsert_meta_marketing_integration", {
    p_api_version: parsed.apiVersion ?? null,
    p_access_token: parsed.accessToken ?? null,
    p_encryption_key: parsed.accessToken != null ? process.env.META_TOKEN_ENCRYPTION_KEY! : null,
    p_active: parsed.active ?? null,
  });

  if (error) {
    throw mapQarvonError(error, "Falha ao salvar configuração da Meta Marketing API.");
  }
  const row = data?.[0];
  if (!row) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar configuração da Meta Marketing API.");
  }
  return { apiVersion: row.api_version, active: row.active, hasAccessToken: row.has_access_token };
}

// Único ponto que monta um MetaMarketingClient real — sempre com
// createAdminClient() (igual a dispatchWonConversion): a tabela de
// configuração não-sensível é lida por sessão normal, mas o token em si
// só é alcançável pela RPC get_meta_marketing_access_token, que só
// service_role pode chamar (docs/SECURITY.md). Nunca loga o token.
export async function getMetaMarketingClientForOrganization(organizationId: string): Promise<MetaMarketingClient> {
  const admin = createAdminClient();

  const { data: integration } = await admin
    .from("meta_marketing_integrations")
    .select("api_version, active")
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (!integration?.active) {
    throw new AppError("META_NOT_CONFIGURED", "A integração com a Meta Marketing API não está ativa para esta organização.");
  }

  const encryptionKey = process.env.META_TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    throw new AppError(
      "DATABASE_ERROR",
      "META_TOKEN_ENCRYPTION_KEY não configurado neste ambiente — não é possível decifrar o token da Meta Marketing API.",
    );
  }

  const { data: accessToken, error } = await admin.rpc("get_meta_marketing_access_token", {
    p_organization_id: organizationId,
    p_encryption_key: encryptionKey,
  });

  if (error || !accessToken) {
    throw new AppError("META_NOT_CONFIGURED", "Token da Meta Marketing API não configurado ou não pôde ser decifrado.");
  }

  return new MetaMarketingClient({ accessToken, apiVersion: integration.api_version });
}
