// Fila de saída e envio. A mensagem nasce QUEUED; o despacho revalida tudo e faz o POST uma única vez.
import { connectDb, must, run, audit } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { decrypt } from "@/lib/connect/crypto";
import { createGraph, GraphError, type Graph } from "@/lib/connect/graph";
import { checkSend, type Category } from "@/lib/connect/guard";
import type { Channel, Company, Contact, Db, Json, Message, MessageOrigin } from "@/lib/connect/types";

export interface Deps {
  db: Db;
  now?: () => Date;
  graph?: (token: string) => Graph;
  globalEnabled?: boolean;
}
export const defaultDeps = (): Deps => ({ db: connectDb() });
const nowOf = (d: Deps) => d.now?.() ?? new Date();

export const secretContext = (kind: string, companyId: string, id: string) => `${kind}:${companyId}:${id}`;

export async function graphForConnection(deps: Deps, companyId: string, connectionId: string): Promise<Graph> {
  const s = await must(deps.db.from("connect_connection_secrets").select("token_encrypted").eq("company_id", companyId).eq("connection_id", connectionId).single(), "secret");
  const token = decrypt(s.token_encrypted, secretContext("token", companyId, connectionId));
  return deps.graph ? deps.graph(token) : createGraph(token);
}

export const identifiers = (c: Pick<Contact, "phone" | "bsuid">) => [c.phone, c.bsuid].filter((v): v is string => !!v);

async function isSuppressed(db: Db, companyId: string, contact: Pick<Contact, "phone" | "bsuid">) {
  const ids = identifiers(contact);
  if (!ids.length) return false;
  const rows = await must(db.from("connect_suppressions").select("identifier").eq("company_id", companyId).in("identifier", ids), "suppression");
  return rows.length > 0;
}

export async function evaluateSend(deps: Deps, company: Company, contact: Contact, msg: { id?: string; category: Category; origin: MessageOrigin; number_id: string }) {
  const now = nowOf(deps);
  let recent = 0;
  if (msg.category === "MARKETING") {
    let q = deps.db.from("connect_messages").select("id", { count: "exact", head: true }).eq("company_id", company.id).eq("contact_id", contact.id)
      .eq("category", "MARKETING").eq("direction", "OUT").in("status", ["QUEUED", "SENDING", "ACCEPTED", "SENT", "DELIVERED", "READ", "UNKNOWN"])
      .gte("created_at", new Date(now.getTime() - company.marketing_cap_days * 86_400_000).toISOString());
    if (msg.id) q = q.neq("id", msg.id);
    const { count, error } = await q;
    if (error) throw new Error("Falha ao conferir o limite de frequência.");
    recent = count ?? 0;
  }
  const conv = await deps.db.from("connect_conversations").select("human_until").eq("company_id", company.id).eq("contact_id", contact.id).eq("number_id", msg.number_id).maybeSingle();
  return checkSend({
    globalEnabled: deps.globalEnabled ?? connectEnv().sendingEnabled,
    company, contact, category: msg.category, origin: msg.origin, now, recentMarketing: recent,
    suppressed: await isSuppressed(deps.db, company.id, contact),
    humanUntil: conv.data?.human_until,
  });
}

export interface EnqueueInput {
  numberId: string;
  contact: Contact;
  origin: MessageOrigin;
  category: Category;
  dedupeKey: string;
  content: { type: "text"; body: string } | { type: "template"; name: string; language: string; components: Json[]; preview: string };
  channel?: Channel;
  campaignId?: string;
  createdBy?: string;
}
export type EnqueueResult = { ok: true; message: Message; duplicate: boolean; deferredUntil?: Date } | { ok: false; reason: string };

export async function enqueueMessage(deps: Deps, company: Company, input: EnqueueInput): Promise<EnqueueResult> {
  const { db } = deps;
  const existing = () => db.from("connect_messages").select("*").eq("company_id", company.id).eq("dedupe_key", input.dedupeKey).maybeSingle();
  const prior = (await existing()).data;
  if (prior) return { ok: true, message: prior, duplicate: true };

  const verdict = await evaluateSend(deps, company, input.contact, { category: input.category, origin: input.origin, number_id: input.numberId });
  if (!verdict.ok && !verdict.retryAt) return { ok: false, reason: verdict.reason };

  const content = input.content;
  const to = input.contact.phone ? { to: input.contact.phone } : { recipient: input.contact.bsuid };
  const payload = {
    messaging_product: "whatsapp", recipient_type: "individual", ...to, type: content.type,
    ...(content.type === "text"
      ? { text: { body: content.body } }
      : { template: { name: content.name, language: { code: content.language }, ...(content.components.length ? { components: content.components } : {}) } }),
  } as Json;
  const { data, error } = await db.from("connect_messages").insert({
    organization_id: company.organization_id, company_id: company.id, number_id: input.numberId, contact_id: input.contact.id,
    campaign_id: input.campaignId ?? null, direction: "OUT", origin: input.origin, channel: input.channel ?? "CLOUD", type: content.type,
    body: content.type === "text" ? content.body : content.preview, category: input.category,
    template_name: content.type === "template" ? content.name : null, template_language: content.type === "template" ? content.language : null,
    payload, status: "QUEUED", dedupe_key: input.dedupeKey, created_by: input.createdBy ?? null,
    not_before: (!verdict.ok && verdict.retryAt ? verdict.retryAt : nowOf(deps)).toISOString(),
  }).select("*").single();
  if (error) {
    if (error.code === "23505") {
      const again = (await existing()).data;
      if (again) return { ok: true, message: again, duplicate: true };
    }
    console.error("[connect:enqueue]", error.code, error.message);
    return { ok: false, reason: "Não foi possível registrar a mensagem." };
  }
  await touchConversation(deps, data);
  return { ok: true, message: data, duplicate: false, deferredUntil: verdict.ok ? undefined : verdict.retryAt };
}

/** Cria/atualiza a conversa a partir de uma mensagem. */
export async function touchConversation(deps: Deps, m: Message, extra: { humanUntil?: Date; countUnread?: boolean } = {}) {
  if (!m.contact_id) return null;
  const { db } = deps;
  const current = (await db.from("connect_conversations").select("*").eq("company_id", m.company_id).eq("number_id", m.number_id).eq("contact_id", m.contact_id).maybeSingle()).data;
  const at = m.created_at;
  const newer = !current || at >= current.last_message_at;
  const patch = {
    ...(newer ? { last_message_at: at, last_preview: (m.body ?? `[${m.type}]`).slice(0, 160) } : {}),
    ...(m.direction === "IN" && (!current?.last_inbound_at || at > current.last_inbound_at) && m.origin === "CONTACT" ? { last_inbound_at: at } : {}),
    ...(extra.countUnread ? { unread: (current?.unread ?? 0) + 1, status: "OPEN" as const } : {}),
    ...(extra.humanUntil ? { human_until: extra.humanUntil.toISOString() } : {}),
  };
  if (current) {
    if (Object.keys(patch).length) await run(db.from("connect_conversations").update(patch).eq("id", current.id).eq("company_id", m.company_id), "conversation.update");
    return current.id;
  }
  const inserted = await db.from("connect_conversations").upsert(
    { organization_id: m.organization_id, company_id: m.company_id, number_id: m.number_id, contact_id: m.contact_id, last_message_at: at, ...patch },
    { onConflict: "number_id,contact_id" },
  ).select("id").single();
  return inserted.data?.id ?? null;
}

const finish = (db: Db, m: Message, patch: Partial<Message>) =>
  run(db.from("connect_messages").update({ locked_at: null, status_at: new Date().toISOString(), ...patch }).eq("id", m.id).eq("company_id", m.company_id), "message.finish");

/** Envia uma mensagem já reservada (status SENDING). */
export async function deliver(deps: Deps, m: Message): Promise<Message["status"]> {
  const { db } = deps;
  const company = await must(db.from("connect_companies").select("*").eq("id", m.company_id).single(), "company");
  const contact = m.contact_id ? (await db.from("connect_contacts").select("*").eq("id", m.contact_id).eq("company_id", m.company_id).maybeSingle()).data : null;
  const number = (await db.from("connect_numbers").select("*").eq("id", m.number_id).eq("company_id", m.company_id).maybeSingle()).data;
  const connection = number ? (await db.from("connect_connections").select("*").eq("id", number.connection_id).eq("company_id", m.company_id).maybeSingle()).data : null;
  if (!contact || !number || !connection || number.status !== "ACTIVE" || connection.status !== "CONNECTED") {
    await finish(db, m, { status: "FAILED", error_message: !contact ? "Contato removido." : "Número ou conexão indisponível." });
    return "FAILED";
  }
  // Revalidação imediatamente antes do POST: opt-out, emergência, janela, frequência.
  const verdict = await evaluateSend(deps, company, contact, { id: m.id, category: (m.category ?? "SERVICE") as Category, origin: m.origin, number_id: m.number_id });
  if (!verdict.ok) {
    if (verdict.retryAt) { await finish(db, m, { status: "QUEUED", not_before: verdict.retryAt.toISOString() }); return "QUEUED"; }
    await finish(db, m, { status: "CANCELLED", error_message: verdict.reason });
    return "CANCELLED";
  }
  try {
    const graph = await graphForConnection(deps, m.company_id, connection.id);
    const endpoint = m.channel === "MARKETING" ? "marketing_messages" : "messages";
    const res = await graph<{ messages?: Array<{ id?: string }> }>(`${number.phone_number_id}/${endpoint}`, { method: "POST", body: m.payload });
    const wamid = res.messages?.[0]?.id;
    if (!wamid) { await finish(db, m, { status: "UNKNOWN", error_message: "A Meta respondeu sem o ID da mensagem." }); return "UNKNOWN"; }
    const at = nowOf(deps).toISOString();
    await finish(db, m, { status: "ACCEPTED", wamid, accepted_at: at, payload: null, error_code: null, error_message: null });
    await run(db.from("connect_contacts").update({ last_interaction_at: at }).eq("id", contact.id).eq("company_id", m.company_id), "contact.touch");
    return "ACCEPTED";
  } catch (error) {
    if (!(error instanceof GraphError)) {
      // Falhou antes do POST (ex.: decifrar o token): nada saiu.
      await finish(db, m, { status: "FAILED", error_message: error instanceof Error ? error.message.slice(0, 300) : "Erro interno." });
      return "FAILED";
    }
    const base = { error_code: error.info.code, error_message: error.message };
    if (error.authFailed) {
      await run(db.from("connect_connections").update({ status: "REVOKED", last_error: error.message, last_checked_at: nowOf(deps).toISOString() }).eq("id", connection.id), "connection.revoked");
      await audit(db, { organization_id: m.organization_id, company_id: m.company_id, actor_label: "sistema", action: "connection.token_invalid", target: connection.id });
    }
    if (error.retryable && m.attempts < 5) {
      await finish(db, m, { ...base, status: "QUEUED", not_before: new Date(nowOf(deps).getTime() + 4 ** m.attempts * 1000).toISOString() });
      return "QUEUED";
    }
    const status = error.ambiguous ? "UNKNOWN" : "FAILED";
    await finish(db, m, { ...base, status });
    return status;
  }
}

/** Envio imediato de uma mensagem específica (inbox/teste). Reserva atômica: o worker não pega a mesma. */
export async function deliverNow(deps: Deps, message: Message): Promise<{ status: Message["status"]; error: string | null }> {
  const claimed = (await deps.db.from("connect_messages").update({ status: "SENDING", locked_at: new Date().toISOString(), attempts: message.attempts + 1 })
    .eq("id", message.id).eq("company_id", message.company_id).eq("status", "QUEUED").lte("not_before", new Date(nowOf(deps).getTime() + 1000).toISOString()).select("*").maybeSingle()).data;
  if (claimed) await deliver(deps, claimed);
  const after = await must(deps.db.from("connect_messages").select("status,error_message").eq("id", message.id).single(), "message.read");
  return { status: after.status, error: after.error_message };
}

/** Consome a fila em sequência, respeitando a vazão (padrão conservador de 20 msg/s por processo, limite do Coexistence). */
export async function dispatchQueue(deps: Deps, deadline: number, intervalMs = 50): Promise<number> {
  let sent = 0;
  while (Date.now() < deadline) {
    const batch = await must(deps.db.rpc("connect_claim_messages", { p_limit: 20 }), "claim");
    if (!batch.length) break;
    for (const m of batch) {
      const started = Date.now();
      try { await deliver(deps, m); sent++; } catch (error) { console.error("[connect:dispatch]", error instanceof Error ? error.message : "erro"); }
      const wait = intervalMs - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  }
  return sent;
}
