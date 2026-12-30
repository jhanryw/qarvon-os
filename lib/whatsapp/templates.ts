// Regras puras de template (usadas no servidor e na prévia do navegador).
import { z } from "zod";

export const TEMPLATE_LANGUAGES = [
  { code: "pt_BR", label: "Português (Brasil)" },
  { code: "en_US", label: "English (US)" },
  { code: "es", label: "Español" },
] as const;
// AUTHENTICATION tem estrutura própria na Meta e fica fora deste módulo inicial.
export const TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;

export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  rejectedReason: string | null;
  header: string | null;
  body: string;
  footer: string | null;
  variableCount: number;
  /** false quando exige parâmetro fora do corpo (mídia, botão dinâmico, variável nomeada) — não enviamos. */
  sendable: boolean;
}

// Modelo oficial de teste da Meta. Usado só como referência de prévia quando a lista da conta não está disponível.
export const HELLO_WORLD: MessageTemplate = {
  id: "hello_world",
  name: "hello_world",
  language: "en_US",
  category: "UTILITY",
  status: "APPROVED",
  rejectedReason: null,
  header: "Hello World",
  body: "Welcome and congratulations!! This message demonstrates your ability to send a WhatsApp message notification from the Cloud API, hosted by Meta. Thank you for taking the time to test with us.",
  footer: "WhatsApp Business Platform sample message",
  variableCount: 0,
  sendable: true,
};

export const ACCOUNT_MISMATCH =
  "O Phone Number ID não pertence à conta WhatsApp Business configurada. Confira WHATSAPP_BUSINESS_ACCOUNT_ID.";

/** Índices das variáveis posicionais, sem repetição, em ordem crescente. */
export function variableIndexes(body: string): number[] {
  return [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

export function renderBody(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (match, n) => params[Number(n) - 1]?.trim() || match);
}

interface RawComponent {
  type?: string;
  format?: string;
  text?: string;
  buttons?: Array<{ type?: string; url?: string }>;
}
export interface RawTemplate {
  id?: string;
  name?: string;
  language?: string;
  category?: string;
  status?: string;
  rejected_reason?: string;
  components?: RawComponent[];
}

export function normalizeTemplate(raw: RawTemplate): MessageTemplate {
  const components = raw.components ?? [];
  const find = (type: string) => components.find((c) => c.type?.toUpperCase() === type);
  const body = find("BODY")?.text ?? "";
  const header = find("HEADER");
  const needsOtherParams =
    (header?.format && header.format.toUpperCase() !== "TEXT") ||
    /\{\{/.test(header?.text ?? "") ||
    (find("BUTTONS")?.buttons ?? []).some((b) => /\{\{/.test(b.url ?? "") || ["OTP", "COPY_CODE", "FLOW"].includes(b.type ?? ""));
  const namedVariables = /\{\{\s*[a-z_]/i.test(body);
  return {
    id: raw.id ?? `${raw.name}:${raw.language}`,
    name: raw.name ?? "",
    language: raw.language ?? "",
    category: raw.category ?? "",
    status: raw.status ?? "UNKNOWN",
    rejectedReason: raw.rejected_reason && raw.rejected_reason !== "NONE" ? raw.rejected_reason : null,
    header: header?.text ?? null,
    body,
    footer: find("FOOTER")?.text ?? null,
    variableCount: variableIndexes(body).length,
    sendable: !needsOtherParams && !namedVariables,
  };
}

export const templateNameSchema = z
  .string()
  .regex(/^[a-z0-9_]{1,512}$/, "Nome: use apenas letras minúsculas sem acento, números e _.");
const languageSchema = z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Idioma inválido.");
const paramSchema = z
  .string()
  .trim()
  .min(1, "Preencha todas as variáveis.")
  .max(500, "Variável longa demais.")
  // A Meta recusa quebra de linha, tab e 4+ espaços seguidos em parâmetros.
  .refine((v) => !/[\n\r\t]| {4,}/.test(v), "Variáveis não aceitam quebra de linha, tab ou vários espaços seguidos.");

export const sendTemplateSchema = z.object({
  recipient: z.string().transform((v) => v.replace(/[\s()+.-]/g, "")).pipe(z.string().regex(/^\d{8,15}$/, "Telefone: informe DDI + DDD + número, só dígitos.")),
  templateName: templateNameSchema,
  language: languageSchema,
  params: z.array(paramSchema).max(20).default([]),
});

export const createTemplateSchema = z
  .object({
    name: templateNameSchema,
    language: languageSchema,
    category: z.enum(TEMPLATE_CATEGORIES),
    body: z.string().trim().min(1, "Escreva o corpo da mensagem.").max(1024, "Corpo: máximo de 1024 caracteres."),
    examples: z.array(paramSchema).max(20).default([]),
  })
  .superRefine((value, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const indexes = variableIndexes(value.body);
    if (/\{\{(?!\d+\}\})/.test(value.body)) fail("Use variáveis numeradas: {{1}}, {{2}}…");
    if (indexes.some((n, i) => n !== i + 1)) fail("As variáveis precisam ser sequenciais, começando em {{1}}.");
    if (/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(value.body)) fail("A mensagem não pode começar nem terminar com uma variável.");
    if (value.examples.length !== indexes.length) fail("Informe um exemplo para cada variável.");
  });

export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export function buildCreateTemplatePayload(input: CreateTemplateInput) {
  return {
    name: input.name,
    language: input.language,
    category: input.category,
    components: [
      { type: "BODY", text: input.body, ...(input.examples.length ? { example: { body_text: [input.examples] } } : {}) },
    ],
  };
}
