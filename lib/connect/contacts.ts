import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run, fetchAll } from "@/lib/connect/db";
import { normalizePhone } from "@/lib/connect/phone";
import { identifiers, type Deps } from "@/lib/connect/messaging";
import { emit } from "@/lib/connect/events";
import type { Company, Contact, Json } from "@/lib/connect/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD.").nullish();
export const contactInputSchema = z.object({
  phone: z.string().max(40).nullish(),
  bsuid: z.string().max(160).nullish(),
  name: z.string().trim().max(200).nullish(),
  source: z.string().trim().min(1).max(60).default("MANUAL"),
  external_id: z.string().trim().max(120).nullish(),
  relationship_status: z.string().trim().max(60).nullish(),
  tags: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  custom_fields: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).optional(),
  birth_date: date, joined_at: date, due_at: date, cancelled_at: date,
  unit: z.string().trim().max(120).nullish(), region: z.string().trim().max(120).nullish(), consultant: z.string().trim().max(120).nullish(),
});
export type ContactInput = z.input<typeof contactInputSchema>;

export async function findContact(deps: Deps, companyId: string, key: { phone?: string | null; bsuid?: string | null; source?: string; external_id?: string | null }): Promise<Contact | null> {
  const base = () => deps.db.from("connect_contacts").select("*").eq("company_id", companyId);
  const queries = [
    key.external_id && key.source ? base().eq("source", key.source).eq("external_id", key.external_id) : null,
    key.bsuid ? base().eq("bsuid", key.bsuid) : null,
    key.phone ? base().eq("phone", key.phone) : null,
  ];
  for (const q of queries) {
    if (!q) continue;
    const { data } = await q.maybeSingle();
    if (data) return data;
  }
  return null;
}

/** Cria ou atualiza sem apagar dados: campos ausentes ficam como estão; tags e campos personalizados são mesclados. */
export async function upsertContact(deps: Deps, company: Company, input: ContactInput, options: { emit?: boolean; depth?: number } = {}): Promise<{ contact: Contact; created: boolean }> {
  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Contato inválido.");
  const v = parsed.data;
  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (v.phone && !phone) throw new AppError("VALIDATION_ERROR", "Telefone inválido.");
  const current = await findContact(deps, company.id, { phone, bsuid: v.bsuid, source: v.source, external_id: v.external_id });
  if (!current && !phone && !v.bsuid) throw new AppError("VALIDATION_ERROR", "Informe o telefone.");

  const patch: Partial<Contact> = {};
  for (const k of ["name", "relationship_status", "birth_date", "joined_at", "due_at", "cancelled_at", "unit", "region", "consultant", "external_id"] as const) {
    if (v[k] !== undefined && v[k] !== null && v[k] !== "") patch[k] = v[k];
  }
  if (phone) patch.phone = phone;
  if (v.bsuid) patch.bsuid = v.bsuid;
  if (v.tags) patch.tags = [...new Set([...(current?.tags ?? []), ...v.tags])];
  if (v.custom_fields) patch.custom_fields = { ...(current?.custom_fields ?? {}), ...(v.custom_fields as Record<string, Json>) };

  if (current) {
    // Telefone/BSUID já usado por OUTRO contato: não sequestra o identificador.
    for (const k of ["phone", "bsuid"] as const) {
      if (patch[k] && patch[k] !== current[k]) {
        const other = await findContact(deps, company.id, { [k]: patch[k] });
        if (other && other.id !== current.id) delete patch[k];
      }
    }
    const contact = await must(deps.db.from("connect_contacts").update(patch).eq("id", current.id).eq("company_id", company.id).select("*").single(), "contact.update");
    if (options.emit !== false) {
      if (patch.relationship_status && patch.relationship_status !== current.relationship_status)
        await emit(deps, company, { type: "status.changed", contactId: contact.id, key: `status:${contact.id}:${patch.relationship_status}`, data: { status: patch.relationship_status }, depth: options.depth });
      if (patch.cancelled_at && patch.cancelled_at !== current.cancelled_at)
        await emit(deps, company, { type: "cancellation", contactId: contact.id, key: `cancel:${contact.id}:${patch.cancelled_at}`, depth: options.depth });
    }
    return { contact, created: false };
  }
  const inserted = await deps.db.from("connect_contacts").insert({ ...patch, organization_id: company.organization_id, company_id: company.id, source: v.source }).select("*").single();
  if (inserted.error) {
    if (inserted.error.code === "23505") {
      const again = await findContact(deps, company.id, { phone, bsuid: v.bsuid, source: v.source, external_id: v.external_id });
      if (again) return { contact: again, created: false };
    }
    throw new AppError("DATABASE_ERROR", "Não foi possível salvar o contato.", inserted.error);
  }
  if (options.emit !== false) await emit(deps, company, { type: "contact.created", contactId: inserted.data.id, key: `contact:${inserted.data.id}`, depth: options.depth });
  return { contact: inserted.data, created: true };
}

export async function setConsent(deps: Deps, company: Company, contact: Contact, purpose: "MARKETING" | "UTILITY", granted: boolean, source: string, evidence?: string, userId?: string) {
  await run(deps.db.from("connect_consents").insert({ organization_id: company.organization_id, company_id: company.id, contact_id: contact.id, purpose, granted, source, evidence: evidence ?? null, created_by: userId ?? null }), "consent");
  const patch: Partial<Contact> = purpose === "MARKETING" ? { consent_marketing: granted } : { consent_utility: granted };
  if (purpose === "MARKETING") patch.opted_out_at = granted ? null : new Date().toISOString();
  await run(deps.db.from("connect_contacts").update(patch).eq("id", contact.id).eq("company_id", company.id), "consent.contact");
}

/** Descadastro: revoga, suprime e cancela o que está na fila. */
export async function optOut(deps: Deps, company: Company, contact: Contact, source: string) {
  await setConsent(deps, company, contact, "MARKETING", false, source);
  for (const identifier of identifiers(contact)) {
    await run(deps.db.from("connect_suppressions").upsert({ organization_id: company.organization_id, company_id: company.id, identifier, reason: "OPT_OUT" }, { onConflict: "company_id,identifier" }), "suppress");
  }
  await run(deps.db.from("connect_messages").update({ status: "CANCELLED", error_message: "Contato descadastrado." }).eq("company_id", company.id).eq("contact_id", contact.id).eq("status", "QUEUED"), "optout.queue");
}

export async function removeSuppression(deps: Deps, company: Company, identifier: string) {
  await run(deps.db.from("connect_suppressions").delete().eq("company_id", company.id).eq("identifier", identifier), "unsuppress");
}

/** Exclusão definitiva (LGPD): apaga contato e histórico; a supressão permanece. */
export async function deleteContact(deps: Deps, company: Company, contactId: string) {
  await run(deps.db.from("connect_ai_runs").delete().eq("company_id", company.id).eq("contact_id", contactId), "contact.ai");
  await run(deps.db.from("connect_contacts").delete().eq("company_id", company.id).eq("id", contactId), "contact.delete");
}

// ─── CSV ────────────────────────────────────────────────────────────────────
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const delimiter = (clean.split("\n")[0].match(/;/g)?.length ?? 0) > (clean.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

const HEADERS: Record<string, keyof ContactInput> = {
  telefone: "phone", phone: "phone", whatsapp: "phone", celular: "phone", nome: "name", name: "name", status: "relationship_status",
  tags: "tags", nascimento: "birth_date", adesao: "joined_at", vencimento: "due_at", cancelamento: "cancelled_at",
  unidade: "unit", regional: "region", consultor: "consultant", id_externo: "external_id",
};
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const isoDate = (s: string) => s.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");

export interface ImportRow { line: number; input?: ContactInput; error?: string }
/** Prévia pura: valida e deduplica o arquivo. Colunas desconhecidas viram campos personalizados. */
export function previewImport(text: string, max = 5000): { rows: ImportRow[]; valid: number; invalid: number; duplicates: number } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { rows: [], valid: 0, invalid: 0, duplicates: 0 };
  const keys = header.map((h) => HEADERS[plain(h)] ?? null);
  if (!keys.includes("phone")) return { rows: [{ line: 1, error: "O arquivo precisa de uma coluna “telefone”." }], valid: 0, invalid: 1, duplicates: 0 };
  if (body.length > max) return { rows: [{ line: 1, error: `Máximo de ${max} linhas por importação.` }], valid: 0, invalid: 1, duplicates: 0 };
  const seen = new Set<string>();
  let duplicates = 0;
  const rows: ImportRow[] = [];
  body.forEach((cells, i) => {
    const input: Record<string, unknown> = { source: "CSV" };
    const custom: Record<string, string> = {};
    header.forEach((h, c) => {
      const value = (cells[c] ?? "").trim();
      if (!value) return;
      const k = keys[c];
      if (!k) custom[plain(h).replace(/\W+/g, "_")] = value;
      else if (k === "tags") input.tags = value.split(/[|]/).map((t) => t.trim()).filter(Boolean);
      else if (["birth_date", "joined_at", "due_at", "cancelled_at"].includes(k)) input[k] = isoDate(value);
      else input[k] = value;
    });
    if (Object.keys(custom).length) input.custom_fields = custom;
    const line = i + 2;
    const phone = normalizePhone(input.phone as string | undefined);
    if (!phone) return rows.push({ line, error: "Telefone ausente ou inválido." });
    if (seen.has(phone)) { duplicates++; return; }
    seen.add(phone);
    const parsed = contactInputSchema.safeParse({ ...input, phone });
    rows.push(parsed.success ? { line, input: { ...(input as ContactInput), phone } } : { line, error: parsed.error.issues[0]?.message });
  });
  return { rows, valid: rows.filter((r) => r.input).length, invalid: rows.filter((r) => r.error).length, duplicates };
}

export async function importContacts(deps: Deps, company: Company, text: string, consent: { marketing: boolean; utility: boolean; evidence: string }, userId: string) {
  const preview = previewImport(text);
  let created = 0, updated = 0, failed = preview.invalid;
  for (const row of preview.rows) {
    if (!row.input) continue;
    try {
      const r = await upsertContact(deps, company, row.input, { emit: false });
      if (r.created) created++; else updated++;
      // Importar não autoriza nada: só com declaração explícita e evidência, e nunca reativa quem saiu.
      if (consent.evidence && !r.contact.opted_out_at) {
        if (consent.marketing) await setConsent(deps, company, r.contact, "MARKETING", true, "CSV", consent.evidence, userId);
        if (consent.utility) await setConsent(deps, company, r.contact, "UTILITY", true, "CSV", consent.evidence, userId);
      }
    } catch { failed++; }
  }
  return { created, updated, failed, duplicates: preview.duplicates };
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`; // evita fórmula em planilha
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export async function exportContacts(deps: Deps, companyId: string): Promise<string> {
  const rows = await fetchAll<Contact>((a, b) => deps.db.from("connect_contacts").select("*").eq("company_id", companyId).order("id").range(a, b));
  const cols = ["phone", "name", "source", "relationship_status", "tags", "consent_marketing", "consent_utility", "opted_out_at", "birth_date", "joined_at", "due_at", "unit", "region", "consultant", "purchase_count", "purchase_total"] as const;
  return [cols.join(";"), ...rows.map((r) => cols.map((c) => csvCell(c === "tags" ? r.tags.join("|") : r[c])).join(";"))].join("\n");
}

// ─── Eventos de negócio (ERP, SGA, API) ─────────────────────────────────────
export const eventInputSchema = z.object({
  type: z.string().regex(/^[a-z][a-z0-9_.]{1,63}$/),
  external_id: z.string().max(120).nullish(),
  occurred_at: z.string().datetime({ offset: true }).optional(),
  data: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).default({}),
});

/** Idempotente por (tipo, external_id). Venda confirmada atualiza o histórico de compras uma única vez. */
export async function recordEvent(deps: Deps, company: Company, contact: Contact, input: unknown): Promise<{ duplicate: boolean; id: string | null }> {
  const parsed = eventInputSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Evento inválido.");
  const e = parsed.data;
  const occurred = e.occurred_at ?? new Date().toISOString();
  const { data, error } = await deps.db.from("connect_contact_events").insert({
    organization_id: company.organization_id, company_id: company.id, contact_id: contact.id, type: e.type,
    external_id: e.external_id ?? null, data: e.data, occurred_at: occurred,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return { duplicate: true, id: null };
    throw new AppError("DATABASE_ERROR", "Não foi possível registrar o evento.", error);
  }
  if (e.type === "sale.confirmed") {
    const amount = typeof e.data.amount === "number" && e.data.amount >= 0 ? e.data.amount : 0;
    await run(deps.db.from("connect_contacts").update({
      purchase_count: contact.purchase_count + 1,
      purchase_total: Math.round((Number(contact.purchase_total) + amount) * 100) / 100,
      last_purchase_at: !contact.last_purchase_at || occurred > contact.last_purchase_at ? occurred : contact.last_purchase_at,
    }).eq("id", contact.id).eq("company_id", company.id), "purchase");
  }
  await emit(deps, company, { type: e.type, contactId: contact.id, key: `event:${data.id}`, data: e.data });
  return { duplicate: false, id: data.id };
}
