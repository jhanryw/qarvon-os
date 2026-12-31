// API externa v1: chave por empresa, escopos, limite de taxa e auditoria. n8n e ERP usam isto, nunca o banco.
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run, audit } from "@/lib/connect/db";
import { randomToken, sha256 } from "@/lib/connect/crypto";
import { checkRateLimit } from "@/lib/public-forms/rateLimit";
import { enqueueMessage, type Deps } from "@/lib/connect/messaging";
import { findContact, recordEvent, upsertContact, type ContactInput } from "@/lib/connect/contacts";
import { buildSendParameters } from "@/lib/connect/templates";
import { startRunsForEvent } from "@/lib/connect/automations";
import { normalizePhone } from "@/lib/connect/phone";
import type { ApiKey, Company, Contact } from "@/lib/connect/types";
import type { Category } from "@/lib/connect/guard";

export const SCOPES = ["contacts:write", "events:write", "templates:read", "messages:write", "messages:read", "automations:trigger", "connections:read"] as const;
export const RATE_PER_MINUTE = 120;

export async function createApiKey(deps: Deps, company: Company, name: string, scopes: string[], userId: string) {
  const valid = scopes.filter((s) => (SCOPES as readonly string[]).includes(s));
  if (!name.trim() || !valid.length) throw new AppError("VALIDATION_ERROR", "Informe um nome e ao menos um escopo.");
  const key = `qc_${randomToken(32)}`;
  await run(deps.db.from("connect_api_keys").insert({ organization_id: company.organization_id, company_id: company.id, name: name.trim(), prefix: key.slice(0, 10), key_hash: sha256(key), scopes: valid, created_by: userId }), "key.create");
  return key; // exibida uma única vez
}

export interface ApiRequest { method: string; path: string[]; authorization: string | null; body: unknown; idempotencyKey: string | null }
export interface ApiResponse { status: number; body: unknown }
const reply = (status: number, body: unknown): ApiResponse => ({ status, body });
const fail = (status: number, error: string, message?: string) => reply(status, { error, message });

const contactRef = z.object({ contact_id: z.string().uuid().optional(), phone: z.string().optional(), external_id: z.string().optional(), source: z.string().default("API") });
async function resolveContact(deps: Deps, companyId: string, ref: z.output<typeof contactRef>): Promise<Contact> {
  const contact = ref.contact_id
    ? (await deps.db.from("connect_contacts").select("*").eq("company_id", companyId).eq("id", ref.contact_id).maybeSingle()).data
    : await findContact(deps, companyId, { phone: normalizePhone(ref.phone), source: ref.source, external_id: ref.external_id });
  if (!contact) throw new AppError("NOT_FOUND", "Contato não encontrado.");
  return contact;
}

const publicContact = (c: Contact) => ({ id: c.id, phone: c.phone, name: c.name, tags: c.tags, consent_marketing: c.consent_marketing, consent_utility: c.consent_utility, opted_out: !!c.opted_out_at });

async function route(deps: Deps, company: Company, key: ApiKey, req: ApiRequest): Promise<ApiResponse> {
  const [resource, id, action] = req.path;
  const need = (scope: (typeof SCOPES)[number]) => { if (!key.scopes.includes(scope)) throw new AppError("FORBIDDEN", `Escopo necessário: ${scope}.`); };
  const post = req.method === "POST", get = req.method === "GET";

  if (post && resource === "contacts" && !id) {
    need("contacts:write");
    // Consentimento não é aceito junto do cadastro: precisa de declaração explícita no painel ou em /consent.
    const r = await upsertContact(deps, company, { source: "API", ...(req.body as ContactInput) });
    return reply(r.created ? 201 : 200, publicContact(r.contact));
  }
  if (post && resource === "contacts" && action === "tags") {
    need("contacts:write");
    const { tags } = z.object({ tags: z.array(z.string().min(1).max(60)).min(1).max(20) }).parse(req.body);
    const c = await resolveContact(deps, company.id, { contact_id: z.string().uuid().parse(id), source: "API" });
    const next = [...new Set([...c.tags, ...tags])];
    await run(deps.db.from("connect_contacts").update({ tags: next }).eq("id", c.id).eq("company_id", company.id), "api.tags");
    return reply(200, { id: c.id, tags: next });
  }
  if (post && resource === "contacts" && action === "consent") {
    need("contacts:write");
    const b = z.object({ purpose: z.enum(["MARKETING", "UTILITY"]), granted: z.boolean(), evidence: z.string().min(3).max(500) }).parse(req.body);
    const c = await resolveContact(deps, company.id, { contact_id: z.string().uuid().parse(id), source: "API" });
    const { setConsent, optOut } = await import("@/lib/connect/contacts");
    if (!b.granted && b.purpose === "MARKETING") await optOut(deps, company, c, "API");
    else {
      if (b.granted && b.purpose === "MARKETING" && c.opted_out_at) return fail(409, "OPTED_OUT", "Contato descadastrado só é reativado manualmente.");
      await setConsent(deps, company, c, b.purpose, b.granted, "API", b.evidence);
    }
    return reply(200, { id: c.id });
  }
  if (post && resource === "events" && !id) {
    need("events:write");
    const c = await resolveContact(deps, company.id, contactRef.parse(req.body));
    const r = await recordEvent(deps, company, c, req.body);
    return reply(r.duplicate ? 200 : 201, r);
  }
  if (get && resource === "templates") {
    need("templates:read");
    const rows = await must(deps.db.from("connect_templates").select("id,name,language,category,status").eq("company_id", company.id).neq("status", "DELETED").limit(500), "api.templates");
    return reply(200, { data: rows });
  }
  if (post && resource === "messages" && !id) {
    need("messages:write");
    if (!req.idempotencyKey || req.idempotencyKey.length > 100) return fail(422, "IDEMPOTENCY_KEY_REQUIRED", "Envie o header Idempotency-Key.");
    const b = z.object({ number_id: z.string().uuid().optional(), template: z.object({ name: z.string(), language: z.string(), variables: z.unknown().optional() }).optional(), text: z.string().min(1).max(4096).optional() })
      .and(contactRef).parse(req.body);
    const c = await resolveContact(deps, company.id, b);
    let nq = deps.db.from("connect_numbers").select("*").eq("company_id", company.id).eq("status", "ACTIVE");
    if (b.number_id) nq = nq.eq("id", b.number_id);
    const numbers = await must(nq.limit(2), "api.number");
    if (numbers.length !== 1) return fail(422, "NUMBER_REQUIRED", "Informe number_id de um número ativo.");
    const base = { numberId: numbers[0].id, contact: c, origin: "API" as const, dedupeKey: `api:${key.id}:${req.idempotencyKey}` };
    let result;
    if (b.template) {
      const t = (await deps.db.from("connect_templates").select("*").eq("company_id", company.id).eq("connection_id", numbers[0].connection_id).eq("name", b.template.name).eq("language", b.template.language).eq("status", "APPROVED").maybeSingle()).data;
      if (!t) return fail(422, "TEMPLATE_NOT_APPROVED");
      const p = buildSendParameters(t, b.template.variables, c);
      if (!p.ok) return fail(422, "INVALID_VARIABLES", p.reason);
      result = await enqueueMessage(deps, company, { ...base, category: t.category as Category, content: { type: "template", name: t.name, language: t.language, components: p.components, preview: p.preview } });
    } else if (b.text) {
      result = await enqueueMessage(deps, company, { ...base, category: "SERVICE", content: { type: "text", body: b.text } });
    } else return fail(422, "VALIDATION_ERROR", "Informe template ou text.");
    if (!result.ok) return fail(409, "SEND_BLOCKED", result.reason);
    return reply(result.duplicate ? 200 : 202, { id: result.message.id, status: result.message.status, scheduled_for: result.deferredUntil?.toISOString() ?? null });
  }
  if (get && resource === "messages" && id) {
    need("messages:read");
    const m = (await deps.db.from("connect_messages").select("id,status,status_at,error_code,error_message,accepted_at,delivered_at,read_at").eq("company_id", company.id).eq("id", z.string().uuid().parse(id)).maybeSingle()).data;
    return m ? reply(200, m) : fail(404, "NOT_FOUND");
  }
  if (post && resource === "automations" && action === "trigger") {
    need("automations:trigger");
    const b = contactRef.extend({ event: z.string().regex(/^[a-z][a-z0-9_.]{1,63}$/), idempotency_key: z.string().max(100).optional() }).parse(req.body);
    const a = (await deps.db.from("connect_automations").select("*").eq("company_id", company.id).eq("id", z.string().uuid().parse(id)).maybeSingle()).data;
    const trigger = (a?.definition as { trigger?: { type?: string; event?: string } } | undefined)?.trigger;
    if (!a?.active || trigger?.type !== "webhook" || trigger.event !== b.event) return fail(409, "AUTOMATION_NOT_AVAILABLE", "Automação inativa ou não autorizada para este evento.");
    const c = await resolveContact(deps, company.id, b);
    const started = await startRunsForEvent(deps, company, { type: b.event, contactId: c.id, key: `api:${b.idempotency_key ?? req.idempotencyKey ?? crypto.randomUUID()}:${c.id}` });
    return reply(202, { started });
  }
  if (get && resource === "connections") {
    need("connections:read");
    const [connections, numbers] = await Promise.all([
      must(deps.db.from("connect_connections").select("id,status,webhooks_subscribed,last_checked_at").eq("company_id", company.id), "api.conn"),
      must(deps.db.from("connect_numbers").select("id,connection_id,display_phone_number,status,is_on_biz_app,quality_rating").eq("company_id", company.id), "api.numbers"),
    ]);
    return reply(200, { data: connections.map((c) => ({ ...c, numbers: numbers.filter((n) => n.connection_id === c.id) })) });
  }
  return fail(404, "NOT_FOUND");
}

export async function handleApi(deps: Deps, req: ApiRequest): Promise<ApiResponse> {
  const token = /^Bearer\s+(qc_[\w-]{20,})$/.exec(req.authorization ?? "")?.[1];
  if (!token) return fail(401, "UNAUTHORIZED");
  const key = (await deps.db.from("connect_api_keys").select("*").eq("key_hash", sha256(token)).is("revoked_at", null).maybeSingle()).data;
  if (!key) return fail(401, "UNAUTHORIZED");
  if (!checkRateLimit(`connect:${key.id}`, RATE_PER_MINUTE)) return fail(429, "RATE_LIMITED");
  const company = await must(deps.db.from("connect_companies").select("*").eq("id", key.company_id).single(), "api.company");
  await run(deps.db.from("connect_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id), "key.used");
  try {
    const res = await route(deps, company, key, req);
    if (req.method !== "GET" && res.status < 300) await audit(deps.db, { organization_id: company.organization_id, company_id: company.id, actor_label: `api:${key.prefix}`, action: `api.${req.path[0]}${req.path[2] ? `.${req.path[2]}` : ""}` });
    return res;
  } catch (error) {
    if (error instanceof z.ZodError) return reply(422, { error: "VALIDATION_ERROR", issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    if (error instanceof AppError) {
      const status = error.code === "FORBIDDEN" ? 403 : error.code === "NOT_FOUND" ? 404 : error.code === "VALIDATION_ERROR" ? 422 : 500;
      return fail(status, error.code, status < 500 ? error.message : undefined);
    }
    console.error("[connect:api]", error instanceof Error ? error.message : "erro");
    return fail(500, "INTERNAL_ERROR");
  }
}
