// Templates: sincronização, criação, edição e exclusão pelas APIs oficiais; montagem dos parâmetros de envio.
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run } from "@/lib/connect/db";
import { graphForConnection, type Deps } from "@/lib/connect/messaging";
import { connectEnv } from "@/lib/connect/env";
import type { Connection, Contact, Json, Template } from "@/lib/connect/types";

export const LANGUAGES = [{ code: "pt_BR", label: "Português (Brasil)" }, { code: "en_US", label: "English (US)" }, { code: "es", label: "Español" }] as const;

export type Component = {
  type: string; format?: string; text?: string; example?: Json; add_security_recommendation?: boolean; code_expiration_minutes?: number;
  buttons?: Array<{ type: string; text?: string; url?: string; phone_number?: string; otp_type?: string; example?: Json }>;
};
export const componentsOf = (t: Pick<Template, "components">) => (Array.isArray(t.components) ? (t.components as unknown as Component[]) : []);
const part = (t: Pick<Template, "components">, type: string) => componentsOf(t).find((c) => c.type?.toUpperCase() === type);

export const variableIndexes = (text: string) => [...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

export const templateSchema = z.object({
  name: z.string().regex(/^[a-z0-9_]{1,512}$/, "Nome: use letras minúsculas sem acento, números e _."),
  language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Idioma inválido."),
  category: z.enum(["MARKETING", "UTILITY", "AUTHENTICATION"]),
  header: z.discriminatedUnion("format", [
    z.object({ format: z.literal("TEXT"), text: z.string().min(1).max(60) }),
    z.object({ format: z.enum(["IMAGE", "DOCUMENT"]), handle: z.string().min(1) }),
  ]).optional(),
  body: z.string().trim().max(1024).default(""),
  examples: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
  footer: z.string().trim().max(60).optional(),
  buttons: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("QUICK_REPLY"), text: z.string().min(1).max(25) }),
    z.object({ type: z.literal("URL"), text: z.string().min(1).max(25), url: z.string().url().startsWith("https://"), example: z.string().optional() }),
    z.object({ type: z.literal("PHONE_NUMBER"), text: z.string().min(1).max(25), phone_number: z.string().regex(/^\+?\d{8,15}$/) }),
  ])).max(10).default([]),
  codeExpirationMinutes: z.number().int().min(1).max(90).default(10),
}).superRefine((v, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (v.category === "AUTHENTICATION") return; // texto é fixado pela Meta
  if (!v.body) fail("Escreva o corpo da mensagem.");
  const idx = variableIndexes(v.body);
  if (/\{\{(?!\d+\}\})/.test(v.body)) fail("Use variáveis numeradas: {{1}}, {{2}}…");
  if (idx.some((n, i) => n !== i + 1)) fail("As variáveis precisam ser sequenciais, começando em {{1}}.");
  if (/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(v.body)) fail("A mensagem não pode começar nem terminar com uma variável.");
  if (v.examples.length !== idx.length) fail("Informe um exemplo para cada variável.");
  if (v.buttons.some((b) => b.type === "URL" && b.url.includes("{{1}}") && !b.example)) fail("Informe um exemplo para o link variável.");
});
export type TemplateInput = z.input<typeof templateSchema>;

export function buildComponents(input: z.output<typeof templateSchema>): Component[] {
  if (input.category === "AUTHENTICATION") {
    return [{ type: "BODY", add_security_recommendation: true }, { type: "FOOTER", code_expiration_minutes: input.codeExpirationMinutes }, { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] }];
  }
  const out: Component[] = [];
  if (input.header) out.push(input.header.format === "TEXT" ? { type: "HEADER", format: "TEXT", text: input.header.text } : { type: "HEADER", format: input.header.format, example: { header_handle: [input.header.handle] } });
  out.push({ type: "BODY", text: input.body, ...(input.examples.length ? { example: { body_text: [input.examples] } } : {}) });
  if (input.footer) out.push({ type: "FOOTER", text: input.footer });
  if (input.buttons.length) out.push({ type: "BUTTONS", buttons: input.buttons.map((b) => (b.type === "URL" ? { type: b.type, text: b.text, url: b.url, ...(b.example ? { example: [b.example] } : {}) } : b)) });
  return out;
}

/** Mapeamento: cada item é "contact.name", "contact.due_at", "custom.x" ou texto literal. */
export const variableMapSchema = z.object({
  body: z.array(z.string().max(500)).max(20).default([]),
  headerText: z.string().max(60).optional(),
  headerLink: z.string().url().startsWith("https://").optional(),
  buttonParams: z.array(z.string().max(500)).max(10).default([]),
});
export type VariableMap = z.output<typeof variableMapSchema>;

export function resolveValue(source: string, contact: Contact | null): string {
  if (!source.startsWith("contact.") && !source.startsWith("custom.")) return source.trim();
  if (!contact) return "";
  const key = source.slice(source.indexOf(".") + 1);
  const raw = source.startsWith("custom.") ? contact.custom_fields[key] : (contact as unknown as Record<string, unknown>)[key];
  if (raw === null || raw === undefined) return "";
  const text = String(raw);
  if (key === "name") return text.split(" ")[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.split("-").reverse().join("/") : text;
}

/** Parâmetros do envio. Variável sem valor recusa o destinatário — nunca envia texto incompleto. */
export function buildSendParameters(template: Pick<Template, "components" | "category">, map: unknown, contact: Contact | null): { ok: true; components: Json[]; preview: string } | { ok: false; reason: string } {
  const v = variableMapSchema.parse(map ?? {});
  const clean = (s: string) => resolveValue(s, contact).replace(/[\n\r\t]+| {4,}/g, " ");
  const body = part(template, "BODY")?.text ?? "";
  const need = variableIndexes(body).length;
  const values = Array.from({ length: Math.max(need, template.category === "AUTHENTICATION" ? 1 : 0) }, (_, i) => clean(v.body[i] ?? ""));
  if (values.some((x) => !x)) return { ok: false, reason: "Variável do corpo sem valor." };
  const components: Json[] = [];
  const header = part(template, "HEADER");
  if (header?.format === "TEXT" && /\{\{/.test(header.text ?? "")) {
    const text = clean(v.headerText ?? "");
    if (!text) return { ok: false, reason: "Variável do cabeçalho sem valor." };
    components.push({ type: "header", parameters: [{ type: "text", text }] });
  } else if (header?.format === "IMAGE" || header?.format === "DOCUMENT") {
    if (!v.headerLink) return { ok: false, reason: "Informe o link da mídia do cabeçalho." };
    const kind = header.format.toLowerCase();
    components.push({ type: "header", parameters: [{ type: kind, [kind]: { link: v.headerLink } }] });
  }
  if (values.length) components.push({ type: "body", parameters: values.map((text) => ({ type: "text", text })) });
  const buttons = part(template, "BUTTONS")?.buttons ?? [];
  let n = 0;
  for (const [index, b] of buttons.entries()) {
    const dynamic = (b.type === "URL" && /\{\{/.test(b.url ?? "")) || b.type === "OTP";
    if (!dynamic) continue;
    const text = b.type === "OTP" ? values[0] : clean(v.buttonParams[n++] ?? "");
    if (!text) return { ok: false, reason: "Parâmetro de botão sem valor." };
    components.push({ type: "button", sub_type: "url", index: String(index), parameters: [{ type: "text", text }] });
  }
  return { ok: true, components, preview: body ? body.replace(/\{\{(\d+)\}\}/g, (m, i) => values[Number(i) - 1] ?? m) : "Código de verificação" };
}

interface RawTemplate { id: string; name: string; language: string; category: string; status: string; rejected_reason?: string; components?: Json; quality_score?: { score?: string } }

export async function syncTemplates(deps: Deps, connection: Connection): Promise<number> {
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  const seen: string[] = [];
  let after = "";
  for (let page = 0; page < 30; page++) {
    const res = await graph<{ data?: RawTemplate[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${connection.waba_id}/message_templates`, {
      query: { fields: "id,name,language,category,status,rejected_reason,components,quality_score", limit: "100", ...(after ? { after } : {}) },
    });
    const rows = (res.data ?? []).map((t) => ({
      organization_id: connection.organization_id, company_id: connection.company_id, connection_id: connection.id, meta_id: t.id, name: t.name, language: t.language,
      category: t.category, status: t.status, quality: t.quality_score?.score ?? null, rejected_reason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
      components: t.components ?? [], synced_at: new Date().toISOString(),
    }));
    if (rows.length) await run(deps.db.from("connect_templates").upsert(rows, { onConflict: "connection_id,name,language" }), "templates.upsert");
    seen.push(...rows.map((r) => r.meta_id));
    after = res.paging?.next ? (res.paging.cursors?.after ?? "") : "";
    if (!after) {
      // Só marca como removido após ler a lista inteira.
      const local = await must(deps.db.from("connect_templates").select("id,meta_id").eq("company_id", connection.company_id).eq("connection_id", connection.id), "templates.local");
      const gone = local.filter((t) => !seen.includes(t.meta_id)).map((t) => t.id);
      if (gone.length) await run(deps.db.from("connect_templates").update({ status: "DELETED" }).eq("company_id", connection.company_id).in("id", gone), "templates.gone");
      break;
    }
  }
  return seen.length;
}

export async function createTemplate(deps: Deps, connection: Connection, input: unknown) {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Template inválido.");
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  const components = buildComponents(parsed.data);
  const res = await graph<{ id: string; status?: string; category?: string }>(`${connection.waba_id}/message_templates`, {
    method: "POST", body: { name: parsed.data.name, language: parsed.data.language, category: parsed.data.category, components },
  });
  await run(deps.db.from("connect_templates").upsert({
    organization_id: connection.organization_id, company_id: connection.company_id, connection_id: connection.id, meta_id: res.id, name: parsed.data.name,
    language: parsed.data.language, category: res.category ?? parsed.data.category, status: res.status ?? "PENDING", components: components as unknown as Json,
  }, { onConflict: "connection_id,name,language" }), "templates.create");
  return res;
}

/** A Meta só permite editar APPROVED, REJECTED ou PAUSED; categoria não muda em template aprovado. */
export async function editTemplate(deps: Deps, connection: Connection, template: Template, input: unknown) {
  if (!["APPROVED", "REJECTED", "PAUSED"].includes(template.status)) throw new AppError("VALIDATION_ERROR", "A Meta só permite editar templates aprovados, rejeitados ou pausados.");
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Template inválido.");
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  const components = buildComponents(parsed.data);
  await graph(template.meta_id, { method: "POST", body: { components, ...(template.status === "APPROVED" ? {} : { category: parsed.data.category }) } });
  await run(deps.db.from("connect_templates").update({ components: components as unknown as Json, status: "PENDING" }).eq("id", template.id).eq("company_id", template.company_id), "templates.edit");
}

export async function deleteTemplate(deps: Deps, connection: Connection, template: Template) {
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  await graph(`${connection.waba_id}/message_templates`, { method: "DELETE", query: { hsm_id: template.meta_id, name: template.name } });
  await run(deps.db.from("connect_templates").update({ status: "DELETED" }).eq("id", template.id).eq("company_id", template.company_id), "templates.delete");
}

/** Upload retomável: devolve o header_handle usado no exemplo de cabeçalho com mídia. */
export async function uploadHeaderMedia(deps: Deps, connection: Connection, file: { name: string; type: string; bytes: ArrayBuffer }): Promise<string> {
  if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) throw new AppError("VALIDATION_ERROR", "Envie JPG, PNG ou PDF.");
  if (file.bytes.byteLength > 5 * 1024 * 1024) throw new AppError("VALIDATION_ERROR", "Arquivo acima de 5 MB.");
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  const session = await graph<{ id: string }>(`${connectEnv().appId}/uploads`, { method: "POST", query: { file_name: file.name, file_length: String(file.bytes.byteLength), file_type: file.type } });
  const res = await graph<{ h: string }>(session.id, { method: "POST", raw: file.bytes, headers: { file_offset: "0" } });
  return res.h;
}
