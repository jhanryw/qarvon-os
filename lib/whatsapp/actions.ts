"use server";

import { AppError } from "@/lib/errors";
import { requireWhatsAppAccess } from "@/lib/whatsapp/access";
import { WhatsAppClient } from "@/lib/whatsapp/client";
import { WhatsAppApiError, type WhatsAppErrorInfo } from "@/lib/whatsapp/errors";
import { recordMessage } from "@/lib/whatsapp/history";
import { sendTestTemplate, type SendOutcome } from "@/lib/whatsapp/service";
import { ACCOUNT_MISMATCH, buildCreateTemplatePayload, createTemplateSchema } from "@/lib/whatsapp/templates";

function failure(error: unknown, label: string) {
  if (error instanceof AppError) return { success: false as const, message: error.message };
  if (error instanceof WhatsAppApiError) return { success: false as const, message: error.info.message, meta: error.info };
  // Só o nome do erro: nunca o objeto (poderia carregar header ou payload).
  console.error(`[whatsapp:${label}]`, error instanceof Error ? error.name : "erro");
  return { success: false as const, message: "Não foi possível completar a operação." };
}

export async function sendTestMessageAction(input: unknown): Promise<SendOutcome> {
  try {
    const { config, organizationId, profile } = await requireWhatsAppAccess();
    return await sendTestTemplate(input, { config, organizationId, userId: profile.id, record: recordMessage });
  } catch (error) {
    return failure(error, "send");
  }
}

export type CreateTemplateOutcome =
  | { success: true; id: string; status: string | null; category: string | null }
  | { success: false; message: string; meta?: WhatsAppErrorInfo };

export async function createTemplateAction(input: unknown): Promise<CreateTemplateOutcome> {
  try {
    const { config } = await requireWhatsAppAccess();
    const parsed = createTemplateSchema.safeParse(input);
    if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
    if (!config.connection) return { success: false, message: "Conexão não configurada: faltam credenciais no servidor." };
    const client = new WhatsAppClient(config.connection);
    if (!(await client.accountOwnsPhoneNumber())) return { success: false, message: ACCOUNT_MISMATCH };
    const result = await client.createTemplate(buildCreateTemplatePayload(parsed.data));
    return { success: true, id: result.id, status: result.status ?? null, category: result.category ?? null };
  } catch (error) {
    return failure(error, "createTemplate");
  }
}
