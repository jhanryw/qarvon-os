// Configuração do ambiente de teste da WhatsApp Cloud API. Somente server-side.
// Hoje existe UMA conexão (variáveis de ambiente). Quando houver Embedded Signup, a conexão passa a vir de uma
// tabela cifrada por organização — o resto do módulo só conhece WhatsAppConnection.

export const DEFAULT_WHATSAPP_API_VERSION = "v25.0";

export interface WhatsAppConnection {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string | null;
  apiVersion: string;
}

export interface WhatsAppConfig {
  connection: WhatsAppConnection | null;
  organizationId: string | null;
  /** Destinatários autorizados (só dígitos, com DDI). Envio para fora desta lista é recusado. */
  testRecipients: string[];
  /** Nomes (nunca valores) das variáveis que faltam. */
  missing: string[];
}

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function readWhatsAppConfig(env: Record<string, string | undefined> = process.env): WhatsAppConfig {
  const read = (name: string) => env[name]?.trim() || "";
  const version = read("WHATSAPP_GRAPH_API_VERSION");
  const accessToken = read("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = read("WHATSAPP_PHONE_NUMBER_ID");
  const businessAccountId = read("WHATSAPP_BUSINESS_ACCOUNT_ID");
  const organizationId = read("WHATSAPP_ORGANIZATION_ID");
  const testRecipients = read("WHATSAPP_TEST_RECIPIENT").split(",").map(onlyDigits).filter(Boolean);

  const missing = [
    !accessToken && "WHATSAPP_ACCESS_TOKEN",
    !/^\d+$/.test(phoneNumberId) && "WHATSAPP_PHONE_NUMBER_ID",
    !/^\d+$/.test(businessAccountId) && "WHATSAPP_BUSINESS_ACCOUNT_ID",
    !organizationId && "WHATSAPP_ORGANIZATION_ID",
    testRecipients.length === 0 && "WHATSAPP_TEST_RECIPIENT",
  ].filter((name): name is string => Boolean(name));

  // IDs vão no caminho da URL: só dígitos. Versão fora do formato cai no padrão.
  const connection = accessToken && /^\d+$/.test(phoneNumberId)
    ? {
        accessToken,
        phoneNumberId,
        businessAccountId: /^\d+$/.test(businessAccountId) ? businessAccountId : null,
        apiVersion: /^v\d+\.\d+$/.test(version) ? version : DEFAULT_WHATSAPP_API_VERSION,
      }
    : null;

  return { connection, organizationId: organizationId || null, testRecipients, missing };
}
