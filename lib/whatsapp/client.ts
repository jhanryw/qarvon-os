// Cliente HTTP da WhatsApp Cloud API (Graph API oficial). Separado de propósito do cliente da Marketing API
// (lib/meta-marketing), que é somente leitura. Token só no header Authorization; nada é logado aqui.
// Sem retry: repetir um POST de envio duplicaria a mensagem.
import type { WhatsAppConnection } from "@/lib/whatsapp/config";
import { toWhatsAppError, WhatsAppApiError } from "@/lib/whatsapp/errors";
import { normalizeTemplate, type MessageTemplate, type RawTemplate } from "@/lib/whatsapp/templates";

const BASE = "https://graph.facebook.com";
const TIMEOUT_MS = 20_000;
const MAX_TEMPLATE_PAGES = 10;

export interface SendResult {
  messageId: string;
  messageStatus: string | null;
  waId: string | null;
}
export interface PhoneNumberInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  code_verification_status?: string;
}

export class WhatsAppClient {
  constructor(
    private readonly connection: WhatsAppConnection,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(path: string, body?: unknown): Promise<T> {
    const { accessToken, apiVersion } = this.connection;
    let response: Response;
    let payload: unknown;
    try {
      response = await this.fetchImpl(`${BASE}/${apiVersion}/${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      payload = await response.json().catch(() => null);
    } catch {
      throw new WhatsAppApiError({
        message: "Sem resposta da Meta (rede ou tempo esgotado).",
        hint: body ? "Confira no WhatsApp do destinatário antes de reenviar: a mensagem pode ter sido aceita." : null,
        httpStatus: null,
        code: null,
        subcode: null,
        fbtraceId: null,
      });
    }
    if (!response.ok || payload === null) throw toWhatsAppError(response.status, payload, accessToken);
    return payload as T;
  }

  private wabaId(): string {
    const id = this.connection.businessAccountId;
    if (!id) {
      throw new WhatsAppApiError({ message: "WHATSAPP_BUSINESS_ACCOUNT_ID não configurado.", hint: null, httpStatus: null, code: null, subcode: null, fbtraceId: null });
    }
    return id;
  }

  getPhoneNumber(): Promise<PhoneNumberInfo> {
    return this.request(`${this.connection.phoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`);
  }

  async getBusinessAccount(): Promise<{ id: string; name?: string }> {
    return this.request(`${this.wabaId()}?fields=id,name`);
  }

  /** O número remetente e a conta precisam ser do mesmo par; trocados, os templates iriam para outra conta. */
  async accountOwnsPhoneNumber(): Promise<boolean> {
    const data = await this.request<{ data?: Array<{ id?: string }> }>(`${this.wabaId()}/phone_numbers?fields=id&limit=100`);
    return (data.data ?? []).some((n) => n.id === this.connection.phoneNumberId);
  }

  async sendTemplate(to: string, name: string, language: string, params: string[]): Promise<SendResult> {
    const data = await this.request<{
      contacts?: Array<{ wa_id?: string }>;
      messages?: Array<{ id?: string; message_status?: string }>;
    }>(`${this.connection.phoneNumberId}/messages`, {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name,
        language: { code: language },
        ...(params.length ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } : {}),
      },
    });
    const message = data.messages?.[0];
    if (!message?.id) {
      throw new WhatsAppApiError({ message: "A Meta respondeu sem o ID da mensagem.", hint: null, httpStatus: 200, code: null, subcode: null, fbtraceId: null });
    }
    return { messageId: message.id, messageStatus: message.message_status ?? null, waId: data.contacts?.[0]?.wa_id ?? null };
  }

  async listTemplates(): Promise<MessageTemplate[]> {
    const fields = "id,name,language,category,status,rejected_reason,components";
    const out: MessageTemplate[] = [];
    let after = "";
    for (let page = 0; page < MAX_TEMPLATE_PAGES; page++) {
      // Pagina pelo cursor (nunca seguindo paging.next, que é uma URL vinda de fora).
      const data = await this.request<{ data?: RawTemplate[]; paging?: { cursors?: { after?: string }; next?: string } }>(
        `${this.wabaId()}/message_templates?fields=${fields}&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      );
      out.push(...(data.data ?? []).map(normalizeTemplate));
      after = data.paging?.next ? (data.paging.cursors?.after ?? "") : "";
      if (!after) break;
    }
    return out;
  }

  createTemplate(payload: unknown): Promise<{ id: string; status?: string; category?: string }> {
    return this.request(`${this.wabaId()}/message_templates`, payload);
  }
}
