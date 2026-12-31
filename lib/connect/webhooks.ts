// Webhooks da Meta: assinatura sobre o corpo cru, deduplicação, processamento assíncrono com retentativa e fila morta.
import { connectDb, must, run, audit } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { hmac, safeEqual, sha256 } from "@/lib/connect/crypto";
import { touchConversation, type Deps } from "@/lib/connect/messaging";
import { upsertContact, findContact, optOut, setConsent, removeSuppression } from "@/lib/connect/contacts";
import { normalizePhone } from "@/lib/connect/phone";
import { emit } from "@/lib/connect/events";
import { maybeAutoReply, isOptOutText } from "@/lib/connect/ai";
import type { Company, Connection, Json, Message, PhoneNumber, Template, WebhookEvent } from "@/lib/connect/types";

export const WEBHOOK_FIELDS = ["messages", "account_update", "history", "smb_app_state_sync", "smb_message_echoes", "user_preferences",
  "message_template_status_update", "message_template_quality_update", "template_category_update", "phone_number_quality_update", "phone_number_name_update"] as const;

export function verifySignature(raw: string | Buffer, header: string | null, secret = connectEnv().appSecret): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  return safeEqual(header.slice(7), hmac(raw, secret));
}

export interface Change { wabaId: string; field: string; value: Record<string, unknown> }
export function splitChanges(body: unknown): Change[] {
  const b = body as { object?: string; entry?: Array<{ id?: string; time?: number; changes?: Array<{ field?: string; value?: unknown }> }> };
  if (b?.object !== "whatsapp_business_account") return [];
  return (b.entry ?? []).flatMap((e) => (e.changes ?? []).filter((c) => c.field && c.value && typeof c.value === "object")
    .map((c) => ({ wabaId: String(e.id ?? ""), field: c.field!, value: c.value as Record<string, unknown> })));
}

const phoneNumberIdOf = (v: Record<string, unknown>) => (v.metadata as { phone_number_id?: string } | undefined)?.phone_number_id ?? null;

/** Grava (idempotente). A empresa vem da NOSSA base, pela conta e pelo número — nunca de um campo livre. */
export async function ingest(deps: Deps, body: unknown): Promise<{ stored: number; duplicates: number }> {
  let stored = 0, duplicates = 0;
  for (const change of splitChanges(body)) {
    const phoneId = phoneNumberIdOf(change.value);
    const info = change.value.waba_info as { waba_id?: string } | undefined;
    // account_update de parceiro pode vir com o ID do portfólio em entry.id.
    const waba = change.field === "account_update" && info?.waba_id ? info.waba_id : change.wabaId;
    const connection = (await deps.db.from("connect_connections").select("*").eq("waba_id", waba).neq("status", "DISCONNECTED").maybeSingle()).data;
    let known = !!connection;
    if (connection && phoneId) {
      const n = (await deps.db.from("connect_numbers").select("id").eq("phone_number_id", phoneId).eq("company_id", connection.company_id).maybeSingle()).data;
      known = !!n;
    }
    const { error } = await deps.db.from("connect_webhook_events").insert({
      organization_id: known ? connection!.organization_id : null, company_id: known ? connection!.company_id : null,
      dedupe_hash: sha256(`${change.wabaId}|${change.field}|${JSON.stringify(change.value)}`), field: change.field, waba_id: waba, phone_number_id: phoneId,
      payload: known ? (change.value as Json) : null, status: known ? "PENDING" : "IGNORED", error: known ? null : "Conta ou número não conectado.",
    });
    if (!error) stored++;
    else if (error.code === "23505") duplicates++;
    else throw new Error(`Falha ao gravar webhook (${error.code}).`); // 500 → a Meta reentrega
  }
  return { stored, duplicates };
}

export async function processWebhooks(deps: Deps, deadline: number) {
  while (Date.now() < deadline) {
    const batch = await must(deps.db.rpc("connect_claim_webhooks", { p_limit: 25 }), "claim.webhooks");
    if (!batch.length) break;
    for (const event of batch) {
      try {
        await handle(deps, event);
        await run(deps.db.from("connect_webhook_events").update({ status: "DONE", processed_at: new Date().toISOString(), error: null }).eq("id", event.id), "webhook.done");
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : "erro";
        console.error("[connect:webhook]", event.field, message);
        await run(deps.db.from("connect_webhook_events").update({
          status: event.attempts >= 8 ? "DEAD" : "FAILED", error: message, next_attempt_at: new Date(Date.now() + 2 ** event.attempts * 30_000).toISOString(),
        }).eq("id", event.id), "webhook.fail");
      }
    }
  }
}

export async function retryDead(deps: Deps, companyId: string) {
  await run(deps.db.from("connect_webhook_events").update({ status: "PENDING", attempts: 0, next_attempt_at: new Date().toISOString() }).eq("company_id", companyId).eq("status", "DEAD"), "webhook.retry");
}

interface WaMessage {
  id: string; from?: string; to?: string; from_user_id?: string; to_user_id?: string; timestamp?: string; type?: string;
  text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: { caption?: string }; video?: { caption?: string }; document?: { caption?: string; filename?: string };
  revoke?: { original_message_id?: string }; edit?: { original_message_id?: string; message?: { text?: { body?: string }; image?: { caption?: string } } };
  history_context?: { status?: string }; errors?: Array<{ code?: number }>;
}
// Mídia não é baixada nem armazenada: só o tipo e a legenda.
export function textOf(m: WaMessage): string | null {
  return m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title
    ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? m.document?.filename ?? null;
}
const at = (ts: string | number | undefined) => new Date(Number(ts ?? 0) * 1000 || Date.now()).toISOString();

async function insertMessage(deps: Deps, row: Partial<Message>): Promise<Message | null> {
  const { data, error } = await deps.db.from("connect_messages").insert(row).select("*").single();
  if (!error) return data;
  if (error.code === "23505") return null; // já temos (enviada por nós ou reentrega)
  throw new Error(`Falha ao gravar mensagem (${error.code}).`);
}

async function contactFor(deps: Deps, company: Company, who: { phone?: string | null; bsuid?: string | null; name?: string | null }, source: string, emitCreated = true) {
  const phone = normalizePhone(who.phone ? `+${who.phone.replace(/^\+/, "")}` : null);
  if (!phone && !who.bsuid) return null;
  const existing = await findContact(deps, company.id, { phone, bsuid: who.bsuid });
  if (existing) {
    const patch = { ...(who.bsuid && !existing.bsuid ? { bsuid: who.bsuid } : {}), ...(phone && !existing.phone ? { phone } : {}), ...(who.name && !existing.name ? { name: who.name } : {}) };
    if (!Object.keys(patch).length) return existing;
    return (await deps.db.from("connect_contacts").update(patch).eq("id", existing.id).select("*").single()).data ?? existing;
  }
  return (await upsertContact(deps, company, { phone: phone ? `+${phone}` : null, bsuid: who.bsuid, name: who.name, source }, { emit: emitCreated })).contact;
}

const STATUS: Record<string, string> = { sent: "SENT", delivered: "DELIVERED", read: "READ", played: "READ", failed: "FAILED" };

async function onMessages(deps: Deps, company: Company, number: PhoneNumber, v: Record<string, unknown>) {
  const contacts = (v.contacts ?? []) as Array<{ wa_id?: string; user_id?: string; profile?: { name?: string } }>;
  for (const m of (v.messages ?? []) as WaMessage[]) {
    const profile = contacts.find((c) => (m.from && c.wa_id === m.from) || (m.from_user_id && c.user_id === m.from_user_id)) ?? contacts[0];
    const contact = await contactFor(deps, company, { phone: m.from, bsuid: m.from_user_id ?? profile?.user_id, name: profile?.profile?.name }, "WHATSAPP");
    if (!contact) continue;
    const created = at(m.timestamp);
    const row = await insertMessage(deps, {
      organization_id: company.organization_id, company_id: company.id, number_id: number.id, contact_id: contact.id, direction: "IN", origin: "CONTACT",
      type: m.type ?? "unknown", body: textOf(m), wamid: m.id, status: "RECEIVED", created_at: created, status_at: created,
    });
    if (!row) continue;
    if (!contact.last_inbound_at || created > contact.last_inbound_at) {
      await run(deps.db.from("connect_contacts").update({ last_inbound_at: created, last_interaction_at: created }).eq("id", contact.id), "inbound.touch");
    }
    const conversationId = await touchConversation(deps, row, { countUnread: true });
    const body = row.body ?? "";
    if (isOptOutText(body)) { await optOut(deps, company, contact, "MENSAGEM"); continue; }
    await emit(deps, company, { type: "message.received", contactId: contact.id, key: `msg:${m.id}`, data: { text: body.slice(0, 500) } });
    if (conversationId && body) await maybeAutoReply(deps, company, number, conversationId, row);
  }
  for (const s of (v.statuses ?? []) as Array<{ id: string; status: string; timestamp?: string; pricing?: Json; errors?: Array<{ code?: number; title?: string; message?: string }> }>) {
    const status = STATUS[s.status];
    if (!status) continue;
    const e = s.errors?.[0];
    const found = await must(deps.db.rpc("connect_apply_status", {
      p_company: company.id, p_wamid: s.id, p_status: status, p_at: at(s.timestamp), p_error_code: e?.code ?? null, p_error_message: e?.message ?? e?.title ?? null, p_pricing: s.pricing ?? null,
    }), "apply_status");
    // Status antes da resposta do POST ser gravada: tenta de novo mais tarde (só enquanto há envio em curso).
    if (!found) {
      const inFlight = await deps.db.from("connect_messages").select("id", { count: "exact", head: true }).eq("company_id", company.id).eq("status", "SENDING");
      if (inFlight.count) throw new Error("Status de mensagem ainda não registrada.");
    }
    if (e?.code === 131050) {
      const sent = (await deps.db.from("connect_messages").select("contact_id").eq("company_id", company.id).eq("wamid", s.id).maybeSingle()).data;
      const c = sent?.contact_id ? (await deps.db.from("connect_contacts").select("*").eq("id", sent.contact_id).maybeSingle()).data : null;
      if (c) await optOut(deps, company, c, "META_131050");
    }
  }
}

async function onEchoes(deps: Deps, company: Company, number: PhoneNumber, v: Record<string, unknown>) {
  for (const m of (v.message_echoes ?? []) as WaMessage[]) {
    if (m.type === "revoke" || m.type === "edit") {
      const original = m.revoke?.original_message_id ?? m.edit?.original_message_id;
      if (original) await run(deps.db.from("connect_messages").update({ body: m.type === "revoke" ? "Mensagem apagada" : (m.edit?.message?.text?.body ?? m.edit?.message?.image?.caption ?? null) }).eq("company_id", company.id).eq("wamid", original), "echo.edit");
      continue;
    }
    const contact = await contactFor(deps, company, { phone: m.to, bsuid: m.to_user_id }, "WHATSAPP", false);
    if (!contact) continue;
    const created = at(m.timestamp);
    const row = await insertMessage(deps, {
      organization_id: company.organization_id, company_id: company.id, number_id: number.id, contact_id: contact.id, direction: "OUT", origin: "PHONE_APP",
      type: m.type ?? "unknown", body: textOf(m), wamid: m.id, status: "SENT", created_at: created, status_at: created,
    });
    if (!row) continue;
    const ai = (await deps.db.from("connect_ai_settings").select("handoff_minutes").eq("company_id", company.id).maybeSingle()).data;
    // Alguém atendeu pelo celular: robô e IA recuam.
    await touchConversation(deps, row, { humanUntil: new Date(Date.parse(created) + (ai?.handoff_minutes ?? 720) * 60_000) });
    await run(deps.db.from("connect_messages").update({ status: "CANCELLED", error_message: "Atendente respondeu pelo celular." }).eq("company_id", company.id).eq("contact_id", contact.id).eq("status", "QUEUED").in("origin", ["AI", "AUTOMATION"]), "echo.cancel");
  }
}

async function onHistory(deps: Deps, company: Company, number: PhoneNumber, v: Record<string, unknown>) {
  const chunks = (v.history ?? []) as Array<{ metadata?: { progress?: number }; errors?: Array<{ code?: number; message?: string }>; threads?: Array<{ id?: string; context?: { wa_id?: string; user_id?: string }; messages?: WaMessage[] }> }>;
  // Cliente escolheu não importar: descarta o que chegar.
  if (number.sync_history_status === "SKIPPED") return;
  for (const chunk of chunks) {
    const declined = chunk.errors?.find((e) => e.code === 2593109);
    if (declined || chunk.errors?.length) {
      await run(deps.db.from("connect_numbers").update({ sync_history_status: declined ? "DECLINED" : "FAILED", sync_error: chunk.errors?.[0]?.message ?? null }).eq("id", number.id), "history.error");
      continue;
    }
    for (const thread of chunk.threads ?? []) {
      const contact = await contactFor(deps, company, { phone: thread.context?.wa_id ?? thread.id, bsuid: thread.context?.user_id }, "WHATSAPP", false);
      if (!contact) continue;
      let latest: Message | null = null;
      for (const m of thread.messages ?? []) {
        const mine = !!m.from && !!number.display_phone_number && normalizePhone(`+${m.from}`) === normalizePhone(`+${number.display_phone_number.replace(/\D/g, "")}`);
        const created = at(m.timestamp);
        const row = await insertMessage(deps, {
          organization_id: company.organization_id, company_id: company.id, number_id: number.id, contact_id: contact.id, direction: mine ? "OUT" : "IN", origin: "HISTORY",
          type: m.type ?? "unknown", body: textOf(m), wamid: m.id, status: mine ? "SENT" : "RECEIVED", created_at: created, status_at: created,
        });
        if (row && (!latest || row.created_at > latest.created_at)) latest = row;
      }
      // Histórico não abre janela de atendimento nem dispara automações.
      if (latest) await touchConversation(deps, latest);
    }
    const progress = chunk.metadata?.progress;
    if (typeof progress === "number") {
      const current = (await deps.db.from("connect_numbers").select("sync_history_progress").eq("id", number.id).single()).data?.sync_history_progress ?? 0;
      const best = Math.max(current, Math.min(100, progress));
      await run(deps.db.from("connect_numbers").update({ sync_history_progress: best, sync_history_status: best >= 100 ? "DONE" : "RECEIVING" }).eq("id", number.id), "history.progress");
    }
  }
}

async function onStateSync(deps: Deps, company: Company, number: PhoneNumber, v: Record<string, unknown>) {
  for (const s of (v.state_sync ?? []) as Array<{ type?: string; action?: string; contact?: { full_name?: string; phone_number?: string; user_id?: string } }>) {
    // Remoção na agenda do celular não apaga o contato nem o histórico.
    if (s.type !== "contact" || s.action === "remove") continue;
    await contactFor(deps, company, { phone: s.contact?.phone_number, bsuid: s.contact?.user_id, name: s.contact?.full_name }, "WHATSAPP_APP", false);
  }
  await run(deps.db.from("connect_numbers").update({ sync_contacts_status: "DONE" }).eq("id", number.id).in("sync_contacts_status", ["REQUESTED", "RECEIVING"]), "state.done");
}

async function onPreferences(deps: Deps, company: Company, v: Record<string, unknown>) {
  for (const p of (v.user_preferences ?? []) as Array<{ wa_id?: string; user_id?: string; category?: string; value?: string; timestamp?: number }>) {
    if (p.category !== "marketing_messages") continue;
    const contact = await contactFor(deps, company, { phone: p.wa_id, bsuid: p.user_id }, "WHATSAPP", false);
    if (!contact) continue;
    if (p.value === "stop") await optOut(deps, company, contact, "PREFERENCIA_WHATSAPP");
    // "resume" desfaz o bloqueio feito pela própria preferência; não recria consentimento retirado por outro meio.
    else if (p.value === "resume") {
      const last = (await deps.db.from("connect_consents").select("source,granted").eq("contact_id", contact.id).eq("purpose", "MARKETING").order("id", { ascending: false }).limit(1).maybeSingle()).data;
      if (last && !last.granted && last.source === "PREFERENCIA_WHATSAPP") {
        await setConsent(deps, company, contact, "MARKETING", true, "PREFERENCIA_WHATSAPP");
        for (const i of [contact.phone, contact.bsuid]) if (i) await removeSuppression(deps, company, i);
      }
    }
  }
}

async function onTemplate(deps: Deps, connection: Connection, field: string, v: Record<string, unknown>) {
  const metaId = String(v.message_template_id ?? "");
  if (!metaId) return;
  const patch: Record<string, string | null> = {};
  if (field === "message_template_status_update") {
    patch.status = String(v.event ?? "UNKNOWN");
    patch.rejected_reason = v.reason && v.reason !== "NONE" ? String(v.reason) : null;
    if (v.message_template_category) patch.category = String(v.message_template_category);
  } else if (field === "message_template_quality_update") patch.quality = String(v.new_quality_score ?? "UNKNOWN");
  else if (v.new_category) patch.category = String(v.new_category);
  if (!Object.keys(patch).length) return;
  await run(deps.db.from("connect_templates").update(patch as Partial<Template>).eq("connection_id", connection.id).eq("meta_id", metaId), "template.webhook");
  await audit(deps.db, { organization_id: connection.organization_id, company_id: connection.company_id, actor_label: "Meta", action: "template.changed", target: String(v.message_template_name ?? metaId), meta: patch });
}

async function onAccount(deps: Deps, company: Company, connection: Connection, v: Record<string, unknown>) {
  const event = String(v.event ?? "");
  const reason = (v.disconnection_info as { reason?: string } | undefined)?.reason ?? event;
  if (event === "PARTNER_REMOVED" || event === "ACCOUNT_DELETED") {
    const { disconnect } = await import("@/lib/connect/onboarding");
    await disconnect(deps, company, connection, null, reason);
    return;
  }
  if (event === "ACCOUNT_OFFBOARDED") await run(deps.db.from("connect_connections").update({ status: "ERROR", last_error: "Número desconectado do app Business (ACCOUNT_OFFBOARDED)." }).eq("id", connection.id), "account.off");
  if (event === "ACCOUNT_RECONNECTED") await run(deps.db.from("connect_connections").update({ status: "CONNECTED", last_error: null }).eq("id", connection.id), "account.on");
  if (event === "MM_LITE_TERMS_SIGNED") await run(deps.db.from("connect_connections").update({ marketing_status: "ONBOARDED" }).eq("id", connection.id), "account.mm");
  if (["ACCOUNT_RESTRICTION", "ACCOUNT_VIOLATION", "DISABLED_UPDATE"].includes(event)) await run(deps.db.from("connect_connections").update({ last_error: `Aviso da Meta: ${event}` }).eq("id", connection.id), "account.warn");
  await audit(deps.db, { organization_id: company.organization_id, company_id: company.id, actor_label: "Meta", action: "account.update", target: connection.id, meta: { event } });
}

export async function handle(deps: Deps, event: WebhookEvent) {
  if (!event.company_id) return;
  const company = await must(deps.db.from("connect_companies").select("*").eq("id", event.company_id).single(), "company");
  const connection = (await deps.db.from("connect_connections").select("*").eq("company_id", company.id).eq("waba_id", event.waba_id!).neq("status", "DISCONNECTED").maybeSingle()).data;
  if (!connection) return;
  const v = (event.payload ?? {}) as Record<string, unknown>;
  if (event.field === "account_update") return onAccount(deps, company, connection, v);
  if (event.field.startsWith("message_template") || event.field === "template_category_update") return onTemplate(deps, connection, event.field, v);
  if (event.field === "phone_number_quality_update") {
    const display = String(v.display_phone_number ?? "").replace(/\D/g, "");
    const limit = String(v.max_daily_conversations_per_business ?? v.current_limit ?? "");
    const numbers = await must(deps.db.from("connect_numbers").select("id,display_phone_number").eq("connection_id", connection.id), "numbers");
    for (const n of numbers) if (limit && n.display_phone_number?.replace(/\D/g, "") === display) await run(deps.db.from("connect_numbers").update({ messaging_limit: limit }).eq("id", n.id), "limit");
    return;
  }
  const number = event.phone_number_id ? (await deps.db.from("connect_numbers").select("*").eq("company_id", company.id).eq("phone_number_id", event.phone_number_id).maybeSingle()).data : null;
  if (!number) return;
  if (event.field === "messages") return onMessages(deps, company, number, v);
  if (event.field === "smb_message_echoes") return onEchoes(deps, company, number, v);
  if (event.field === "history") return onHistory(deps, company, number, v);
  if (event.field === "smb_app_state_sync") return onStateSync(deps, company, number, v);
  if (event.field === "user_preferences") return onPreferences(deps, company, v);
}

export const webhookDeps = (): Deps => ({ db: connectDb() });
