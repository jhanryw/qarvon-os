// Segmentação AND/OR avaliada em TypeScript (pura): nenhum filtro do usuário vira SQL.
import { z } from "zod";
import { must, fetchAll } from "@/lib/connect/db";
import type { Contact, Db, Segment } from "@/lib/connect/types";
import { OPERATORS, SEGMENT_FIELDS, type Group, type Rule } from "@/lib/connect/catalog";

export { OPERATORS, SEGMENT_FIELDS, type Group, type Rule };



const ruleSchema = z.object({
  field: z.string().refine((f) => f in SEGMENT_FIELDS || /^custom\.[\w]{1,60}$/.test(f), "Campo inválido."),
  op: z.enum(Object.keys(OPERATORS) as [keyof typeof OPERATORS]),
  value: z.union([z.string().max(200), z.number(), z.boolean()]).optional(),
});
export const groupSchema: z.ZodType<Group> = z.lazy(() => z.object({ op: z.enum(["AND", "OR"]), rules: z.array(z.union([ruleSchema, groupSchema])).max(30) }));

const days = (from: string | null, to: number) => (from ? Math.floor((to - new Date(from).getTime()) / 86_400_000) : null);

function valueOf(c: Contact, field: string, now: Date): unknown {
  if (field.startsWith("custom.")) return c.custom_fields[field.slice(7)] ?? null;
  if (field === "days_since_interaction") return days(c.last_interaction_at ?? c.last_inbound_at, now.getTime());
  if (field === "days_since_purchase") return days(c.last_purchase_at, now.getTime());
  if (field === "days_until_due") return c.due_at ? Math.round((Date.parse(c.due_at) - Date.parse(now.toISOString().slice(0, 10))) / 86_400_000) : null;
  return c[field as keyof Contact] ?? null;
}

function matchRule(c: Contact, r: Rule, now: Date): boolean {
  const v = valueOf(c, r.field, now);
  const empty = v === null || v === "" || (Array.isArray(v) && v.length === 0);
  if (r.op === "empty") return empty;
  if (r.op === "not_empty") return !empty;
  const want = String(r.value ?? "").toLowerCase();
  if (Array.isArray(v)) {
    const has = v.some((x) => String(x).toLowerCase() === want);
    return r.op === "eq" || r.op === "contains" ? has : r.op === "neq" || r.op === "not_contains" ? !has : false;
  }
  if (r.op === "neq") return String(v ?? "").toLowerCase() !== want;
  if (r.op === "not_contains") return !String(v ?? "").toLowerCase().includes(want);
  if (empty) return false;
  const text = String(v).toLowerCase();
  if (r.op === "eq") return typeof v === "number" ? v === Number(r.value) : text === want;
  if (r.op === "contains") return text.includes(want);
  const numeric = !Number.isNaN(Number(r.value)) && !Number.isNaN(Number(v));
  const [a, b]: [number | string, number | string] = numeric ? [Number(v), Number(r.value)] : [text, want];
  return r.op === "gt" ? a > b : r.op === "gte" ? a >= b : r.op === "lt" ? a < b : a <= b;
}

/** Grupo vazio não seleciona ninguém (evita "todos" por engano). */
export function matches(c: Contact, group: Group, now = new Date()): boolean {
  if (!group.rules.length) return false;
  const test = (r: Rule | Group) => ("rules" in r ? matches(c, r, now) : matchRule(c, r, now));
  return group.op === "AND" ? group.rules.every(test) : group.rules.some(test);
}

export async function segmentContacts(db: Db, segment: Segment, now = new Date()): Promise<Contact[]> {
  const excluded = new Set(segment.excluded_ids);
  const all = await fetchAll<Contact>((a, b) => db.from("connect_contacts").select("*").eq("company_id", segment.company_id).order("id").range(a, b));
  const members = new Set(segment.member_ids);
  const def = segment.kind === "DYNAMIC" ? groupSchema.parse(segment.definition) : null;
  return all.filter((c) => !excluded.has(c.id) && (def ? matches(c, def, now) : members.has(c.id)));
}

export async function previewSegment(db: Db, segment: Segment) {
  const list = await segmentContacts(db, segment);
  const suppressed = new Set((await must(db.from("connect_suppressions").select("identifier").eq("company_id", segment.company_id).limit(1000), "suppressions")).map((s) => s.identifier));
  return {
    total: list.length,
    marketingEligible: list.filter((c) => c.consent_marketing && !c.opted_out_at && !suppressed.has(c.phone ?? "") && !suppressed.has(c.bsuid ?? "")).length,
    sample: list.slice(0, 20),
  };
}

// Recência, frequência e valor (1–5) sobre o histórico recebido do ERP.
export function rfm(c: Pick<Contact, "last_purchase_at" | "purchase_count" | "purchase_total">, now = new Date()) {
  const d = days(c.last_purchase_at, now.getTime());
  const band = (v: number, steps: number[]) => 1 + steps.filter((s) => v >= s).length;
  return { r: d === null ? 1 : 5 - [30, 60, 90, 180].filter((s) => d > s).length, f: band(c.purchase_count, [2, 3, 5, 10]), m: band(Number(c.purchase_total), [100, 300, 1000, 3000]) };
}
