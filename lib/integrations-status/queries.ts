import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { logSupabaseError } from "@/lib/errors";
import { getMetaIntegrationSettings } from "@/lib/integrations/meta/queries";
import { getMetaMarketingIntegrationSettings } from "@/lib/meta-marketing/integration";
import { listGoogleCalendarConnections } from "@/lib/scheduling/queries";

export type IntegrationStatusLevel = "not_configured" | "configured_inactive" | "active_untested" | "ok" | "error";

export interface IntegrationStatus {
  key: string;
  name: string;
  configured: boolean;
  active: boolean | null;
  level: IntegrationStatusLevel;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailureMessage: string | null;
  detail: string;
  configHref: string;
}

function levelFor(configured: boolean, active: boolean | null, hasFailure: boolean, hasSuccess: boolean): IntegrationStatusLevel {
  if (!configured) return "not_configured";
  if (!active) return "configured_inactive";
  if (hasFailure && !hasSuccess) return "error";
  if (hasSuccess) return "ok";
  return "active_untested";
}

// Agregação só de leitura para a Central de integrações — nunca escreve,
// nunca expõe token/segredo, nunca inventa um estado "ok" sem um dado
// real por trás (CLAUDE.md §7, mesmo princípio aplicado a métricas).
// Cada integração busca seu próprio dado de log já existente — nenhuma
// tabela nova criada só para esta tela.
export async function listIntegrationStatuses(): Promise<IntegrationStatus[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createClient();

  const results: IntegrationStatus[] = [];

  // Meta Marketing API — configuração via RPC já existente; execuções
  // via sync_log (join com ad_accounts da organização).
  try {
    const metaMarketing = await getMetaMarketingIntegrationSettings();
    const { data: lastSuccess } = await supabase
      .from("sync_log")
      .select("finished_at")
      .eq("organization_id", organizationId)
      .eq("status", "SUCCESS")
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: lastFailure } = await supabase
      .from("sync_log")
      .select("finished_at, error")
      .eq("organization_id", organizationId)
      .eq("status", "FAILED")
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    results.push({
      key: "meta-marketing",
      name: "Meta Marketing API",
      configured: metaMarketing.hasAccessToken,
      active: metaMarketing.active,
      level: levelFor(metaMarketing.hasAccessToken, metaMarketing.active, Boolean(lastFailure), Boolean(lastSuccess)),
      lastSuccessAt: lastSuccess?.finished_at ?? null,
      lastFailureAt: lastFailure?.finished_at ?? null,
      lastFailureMessage: lastFailure?.error ?? null,
      detail: `Versão ${metaMarketing.apiVersion}`,
      configHref: "/configuracoes/integracoes/meta-marketing",
    });
  } catch (error) {
    logSupabaseError("integrations-status.meta-marketing", error);
    results.push(unavailableStatus("meta-marketing", "Meta Marketing API", "/configuracoes/integracoes/meta-marketing"));
  }

  // Meta Conversions API — configuração via RPC existente; execuções via
  // conversion_events (status SENT/FAILED, 1 linha por negócio fechado).
  try {
    const metaConversions = await getMetaIntegrationSettings();
    const { data: lastSuccess } = await supabase
      .from("conversion_events")
      .select("sent_at")
      .eq("organization_id", organizationId)
      .eq("status", "SENT")
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: lastFailure } = await supabase
      .from("conversion_events")
      .select("created_at, last_error")
      .eq("organization_id", organizationId)
      .eq("status", "FAILED")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    results.push({
      key: "meta-conversions",
      name: "Meta Conversions API",
      configured: metaConversions.hasAccessToken,
      active: metaConversions.active,
      level: levelFor(metaConversions.hasAccessToken, metaConversions.active, Boolean(lastFailure), Boolean(lastSuccess)),
      lastSuccessAt: lastSuccess?.sent_at ?? null,
      lastFailureAt: lastFailure?.created_at ?? null,
      lastFailureMessage: lastFailure?.last_error ?? null,
      detail: metaConversions.pixelId ? `Pixel ${metaConversions.pixelId}` : "Pixel não configurado",
      configHref: "/configuracoes/integracoes/meta",
    });
  } catch (error) {
    logSupabaseError("integrations-status.meta-conversions", error);
    results.push(unavailableStatus("meta-conversions", "Meta Conversions API", "/configuracoes/integracoes/meta"));
  }

  // Google Calendar/Meet — configurado é uma propriedade do AMBIENTE
  // (OAuth client no EasyPanel), não da organização: um GOOGLE_OAUTH_*
  // ausente bloqueia TODOS os usuários, então "configured" aqui é a
  // mesma leitura de presença de variável já usada em
  // lib/meta-marketing/observability.ts (nunca o valor, só presença).
  const googleConfigured = Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim() &&
      process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim(),
  );
  let connections: { revoked_at: string | null; last_auth_error_at: string | null }[] = [];
  try {
    connections = await listGoogleCalendarConnections();
  } catch (error) {
    logSupabaseError("integrations-status.google-calendar", error);
  }
  const activeConnections = connections.filter((c) => !c.revoked_at);
  const lastAuthError = connections
    .map((c) => c.last_auth_error_at)
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1);

  results.push({
    key: "google-calendar",
    name: "Google Calendar e Meet",
    configured: googleConfigured,
    active: googleConfigured ? activeConnections.length > 0 : null,
    level: levelFor(googleConfigured, activeConnections.length > 0, Boolean(lastAuthError), activeConnections.length > 0),
    lastSuccessAt: null,
    lastFailureAt: lastAuthError ?? null,
    lastFailureMessage: lastAuthError ? "Falha de autorização detectada em ao menos uma conexão (ver /configuracoes/agenda)." : null,
    detail: `${activeConnections.length} usuário(s) conectado(s) de ${connections?.length ?? 0}`,
    configHref: "/configuracoes/agenda",
  });

  // Formulário comercial — integration_credentials não tem policy de
  // SELECT para authenticated (só token_hash é sensível, mas RLS é
  // tudo-ou-nada por tabela — igual padrão de meta_marketing_secrets);
  // createAdminClient() aqui só para ESTA leitura (id/active, nunca
  // token_hash), mesmo princípio de getMetaMarketingClientForOrganization.
  // O slug é escolhido livremente no provisionamento manual (supabase/
  // BOOTSTRAP.md, ex.: "lp-qarvon") — não presumimos um valor fixo,
  // consideramos qualquer credencial ativa desta organização.
  const admin = createAdminClient();
  const { data: credentials } = await admin
    .from("integration_credentials")
    .select("id, active")
    .eq("organization_id", organizationId);
  const anyActiveCredential = (credentials ?? []).some((c) => c.active);

  const { data: lastSubmission } = await supabase
    .from("lead_submissions")
    .select("created_at")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  results.push({
    key: "comercial-form",
    name: "Formulário comercial",
    configured: (credentials ?? []).length > 0,
    active: anyActiveCredential,
    level: levelFor((credentials ?? []).length > 0, anyActiveCredential, false, Boolean(lastSubmission)),
    lastSuccessAt: lastSubmission?.created_at ?? null,
    lastFailureAt: null,
    lastFailureMessage: null,
    detail:
      (credentials ?? []).length > 0
        ? `${credentials!.length} credencial(is) cadastrada(s)`
        : "Nenhuma credencial cadastrada (ver supabase/BOOTSTRAP.md)",
    configHref: "/clientes",
  });

  // Resend — só presença de variável; não há log de envio persistido
  // ainda (lib/scheduling/email.ts só loga no console) — "testado" não
  // é afirmado sem esse dado real.
  const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim() && process.env.SCHEDULING_EMAIL_FROM?.trim());
  results.push({
    key: "resend",
    name: "Resend (e-mail transacional)",
    configured: resendConfigured,
    active: resendConfigured,
    level: resendConfigured ? "active_untested" : "not_configured",
    lastSuccessAt: null,
    lastFailureAt: null,
    lastFailureMessage: null,
    detail: resendConfigured
      ? "Variáveis configuradas — nenhum log persistente de envio ainda (ver docs/META_SETUP.md equivalente para Resend)."
      : "RESEND_API_KEY/SCHEDULING_EMAIL_FROM ausentes — e-mails de agendamento só são registrados no log do servidor.",
    configHref: "/configuracoes/agenda",
  });

  return results;
}

function unavailableStatus(key: string, name: string, configHref: string): IntegrationStatus {
  return {
    key,
    name,
    configured: false,
    active: null,
    level: "error",
    lastSuccessAt: null,
    lastFailureAt: null,
    lastFailureMessage: "Falha ao consultar o estado desta integração.",
    detail: "Não foi possível carregar o status agora.",
    configHref,
  };
}
