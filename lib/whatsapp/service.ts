import { WhatsAppClient, type SendResult } from "@/lib/whatsapp/client";
import type { WhatsAppConfig } from "@/lib/whatsapp/config";
import { WhatsAppApiError, type WhatsAppErrorInfo } from "@/lib/whatsapp/errors";
import type { NewWhatsAppMessage } from "@/lib/whatsapp/history";
import { sendTemplateSchema } from "@/lib/whatsapp/templates";

export type SendOutcome =
  | ({ success: true; recorded: boolean } & SendResult)
  | { success: false; message: string; meta?: WhatsAppErrorInfo; recorded?: boolean };

// Regra de envio, sem sessão nem banco (injetados) — testável. A lista de destinatários autorizados é aplicada
// aqui, no servidor; o campo da tela não é confiável.
export async function sendTestTemplate(
  input: unknown,
  deps: {
    config: WhatsAppConfig;
    organizationId: string;
    userId: string;
    record: (row: NewWhatsAppMessage) => Promise<boolean>;
    client?: Pick<WhatsAppClient, "sendTemplate">;
  },
): Promise<SendOutcome> {
  const parsed = sendTemplateSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { recipient, templateName, language, params } = parsed.data;

  const { connection, testRecipients } = deps.config;
  if (!connection) return { success: false, message: "Conexão não configurada: faltam credenciais no servidor." };
  if (!testRecipients.includes(recipient)) {
    return { success: false, message: "Destinatário não autorizado. Só os números de WHATSAPP_TEST_RECIPIENT podem receber envios de teste." };
  }

  const base = {
    organization_id: deps.organizationId,
    created_by: deps.userId,
    recipient,
    template_name: templateName,
    template_language: language,
  };

  try {
    const result = await (deps.client ?? new WhatsAppClient(connection)).sendTemplate(recipient, templateName, language, params);
    const recorded = await deps.record({
      ...base,
      status: "ACCEPTED",
      meta_message_id: result.messageId,
      meta_message_status: result.messageStatus,
      error_code: null,
      error_subcode: null,
      error_message: null,
    });
    return { success: true, recorded, ...result };
  } catch (error) {
    if (!(error instanceof WhatsAppApiError)) throw error;
    const recorded = await deps.record({
      ...base,
      status: "FAILED",
      meta_message_id: null,
      meta_message_status: null,
      error_code: error.info.code,
      error_subcode: error.info.subcode,
      error_message: error.info.message,
    });
    return { success: false, message: error.info.message, meta: error.info, recorded };
  }
}
