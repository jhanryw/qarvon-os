// Erro da Graph API (WhatsApp) já sem segredos: pode ser exibido ao administrador.
export interface WhatsAppErrorInfo {
  message: string;
  hint: string | null;
  httpStatus: number | null;
  code: number | null;
  subcode: number | null;
  fbtraceId: string | null;
}

const HINTS: Record<number, string> = {
  0: "Falha de autenticação: confira WHATSAPP_ACCESS_TOKEN.",
  10: "O token não tem a permissão necessária (whatsapp_business_messaging ou whatsapp_business_management).",
  100: "Parâmetro inválido: confira os IDs configurados e os dados enviados.",
  190: "Token expirado ou inválido. O token temporário do painel dura 24h; gere outro ou use um token de usuário de sistema.",
  200: "Permissão insuficiente do token para este ativo do WhatsApp.",
  130429: "Limite de envio atingido. Aguarde alguns minutos.",
  131030: "Destinatário não está na lista de números autorizados do teste (WhatsApp > API Setup no painel da Meta).",
  131042: "Problema de pagamento na conta do WhatsApp Business.",
  132000: "A quantidade de variáveis não confere com o template.",
  132001: "Template inexistente nesse idioma ou ainda não aprovado.",
  133010: "Número remetente não registrado na Cloud API.",
};

export class WhatsAppApiError extends Error {
  readonly info: WhatsAppErrorInfo;
  constructor(info: WhatsAppErrorInfo) {
    super(info.message);
    this.name = "WhatsAppApiError";
    this.info = info;
  }
}

interface GraphErrorBody {
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
    error_user_msg?: string;
    error_data?: { details?: string };
    fbtrace_id?: string;
  };
}

export function toWhatsAppError(httpStatus: number, body: unknown, secret: string): WhatsAppApiError {
  const e = (body as GraphErrorBody | null)?.error;
  const parts = [e?.message, e?.error_user_msg, e?.error_data?.details].filter(Boolean);
  const raw = [...new Set(parts)].join(" — ") || `A Meta respondeu HTTP ${httpStatus} sem detalhes.`;
  const code = e?.code ?? null;
  return new WhatsAppApiError({
    message: redact(raw, secret),
    hint: (code !== null && HINTS[code]) || null,
    httpStatus,
    code,
    subcode: e?.error_subcode ?? null,
    fbtraceId: e?.fbtrace_id ?? null,
  });
}

export function redact(text: string, secret: string): string {
  const masked = secret ? text.split(secret).join("***") : text;
  return masked.replace(/EAA[A-Za-z0-9]{20,}/g, "***").slice(0, 600);
}
