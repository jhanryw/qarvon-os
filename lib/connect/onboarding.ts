// Embedded Signup (v5), Coexistence, diagnóstico, reconexão e desconexão.
// Os dados do evento do navegador são apenas pistas: tudo é confirmado na Graph API com o token recebido.
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run, audit } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { encrypt, decrypt, randomToken, sha256 } from "@/lib/connect/crypto";
import { createGraph, GraphError, type Graph } from "@/lib/connect/graph";
import { graphForConnection, secretContext, type Deps } from "@/lib/connect/messaging";
import type { Company, Connection, PhoneNumber } from "@/lib/connect/types";

const SESSION_MINUTES = 30;
export const COEXISTENCE_SYNC_HOURS = 24;

const id = z.string().regex(/^\d{1,32}$/);
export const completeSchema = z.object({
  state: z.string().min(20),
  code: z.string().min(10).max(2048),
  event: z.enum(["FINISH", "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"]),
  data: z.object({
    phone_number_id: id.optional(),
    waba_id: id.optional(),                          // v4
    waba_ids: z.array(id).max(10).optional(),
    messaging_account_ids: z.array(id).max(10).optional(), // v5
    primary_waac_ids: z.array(id).max(10).optional(),
    business_id: id.optional(),
    is_on_biz_app: z.boolean().optional(),
  }),
});
export type CompleteInput = z.input<typeof completeSchema>;

export function accountIds(data: z.output<typeof completeSchema>["data"]): string[] {
  return [...new Set([...(data.messaging_account_ids ?? []), ...(data.waba_ids ?? []), ...(data.waba_id ? [data.waba_id] : [])])];
}

export async function openSession(deps: Deps, company: Company, userId: string) {
  const state = randomToken();
  await run(deps.db.from("connect_onboarding_sessions").insert({
    organization_id: company.organization_id, company_id: company.id, user_id: userId, state_hash: sha256(state),
    expires_at: new Date(Date.now() + SESSION_MINUTES * 60_000).toISOString(),
  }), "session.open");
  return state;
}

/** CANCEL / ERROR do popup: só registra. */
export async function abortSession(deps: Deps, companyId: string, userId: string, state: string, info: { status: "CANCELLED" | "FAILED"; step?: string; error?: string }) {
  await run(deps.db.from("connect_onboarding_sessions").update({ status: info.status, current_step: info.step?.slice(0, 80) ?? null, error: info.error?.slice(0, 300) ?? null, finished_at: new Date().toISOString() })
    .eq("state_hash", sha256(state)).eq("company_id", companyId).eq("user_id", userId).eq("status", "OPEN"), "session.abort");
}

async function consumeSession(deps: Deps, company: Company, userId: string, state: string) {
  // Uso único e atômico, amarrado a usuário e empresa.
  const { data } = await deps.db.from("connect_onboarding_sessions").update({ status: "COMPLETED", finished_at: new Date().toISOString() })
    .eq("state_hash", sha256(state)).eq("company_id", company.id).eq("user_id", userId).eq("status", "OPEN").gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (!data) throw new AppError("VALIDATION_ERROR", "Sessão de conexão inválida ou expirada. Comece de novo.");
  return data.id;
}

export async function exchangeCode(code: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const env = connectEnv();
  if (!env.appId || !env.appSecret) throw new AppError("CONFIGURATION_ERROR", "App da Meta não configurado no servidor.");
  const graph = createGraph("", fetchImpl, env);
  const res = await graph<{ access_token?: string }>("oauth/access_token", { query: { client_id: env.appId, client_secret: env.appSecret, code } });
  if (!res.access_token) throw new AppError("META_AUTH_ERROR", "A Meta não devolveu o token.");
  return res.access_token;
}

interface TokenInfo { is_valid?: boolean; app_id?: string; expires_at?: number; scopes?: string[]; granular_scopes?: Array<{ scope: string; target_ids?: string[] }> }
export async function inspectToken(graph: Graph, token: string): Promise<TokenInfo> {
  const env = connectEnv();
  return (await graph<{ data: TokenInfo }>("debug_token", { query: { input_token: token }, token: `${env.appId}|${env.appSecret}` })).data;
}

/** Confere que o token é do nosso app, tem as permissões e realmente alcança a conta informada. */
async function verifyAssets(graph: Graph, token: string, wabaIds: string[]) {
  const info = await inspectToken(graph, token);
  if (!info.is_valid || info.app_id !== connectEnv().appId) throw new AppError("META_AUTH_ERROR", "Token inválido ou de outro aplicativo.");
  const scopes = info.scopes ?? [];
  for (const needed of ["whatsapp_business_management", "whatsapp_business_messaging"]) {
    if (!scopes.includes(needed)) throw new AppError("META_PERMISSION_ERROR", `Permissão ausente no token: ${needed}.`);
  }
  const targets = info.granular_scopes?.find((s) => s.scope === "whatsapp_business_management")?.target_ids ?? [];
  const granted = wabaIds.length ? wabaIds : targets;
  if (!granted.length) throw new AppError("META_PERMISSION_ERROR", "Nenhuma conta do WhatsApp foi autorizada.");
  if (targets.length && granted.some((w) => !targets.includes(w))) throw new AppError("META_PERMISSION_ERROR", "A conta informada não está entre os ativos autorizados.");
  return { info, wabaIds: granted };
}

interface PhoneRow { id: string; display_phone_number?: string; verified_name?: string; quality_rating?: string }
export async function readPhone(graph: Graph, phoneNumberId: string) {
  const p = await graph<{ is_on_biz_app?: boolean; platform_type?: string; whatsapp_business_manager_messaging_limit?: string }>(phoneNumberId, { query: { fields: "is_on_biz_app,platform_type" } });
  // Campo separado: pode não estar disponível em todas as contas.
  const limit = await graph<{ whatsapp_business_manager_messaging_limit?: string }>(phoneNumberId, { query: { fields: "whatsapp_business_manager_messaging_limit" } }).catch(() => null);
  return { isOnBizApp: p.is_on_biz_app === true, platformType: p.platform_type ?? null, limit: limit?.whatsapp_business_manager_messaging_limit ?? null };
}

async function syncNumbers(deps: Deps, graph: Graph, connection: Connection, onlyNew?: { coexistenceIds: string[] }) {
  const list = await graph<{ data?: PhoneRow[] }>(`${connection.waba_id}/phone_numbers`, { query: { fields: "id,display_phone_number,verified_name,quality_rating", limit: "100" } });
  for (const p of list.data ?? []) {
    const detail = await readPhone(graph, p.id);
    const existing = (await deps.db.from("connect_numbers").select("*").eq("phone_number_id", p.id).maybeSingle()).data;
    if (existing && existing.company_id !== connection.company_id) throw new AppError("VALIDATION_ERROR", "Um dos números já está vinculado a outra empresa.");
    const coexistence = detail.isOnBizApp && detail.platformType === "CLOUD_API";
    const row = {
      connection_id: connection.id, display_phone_number: p.display_phone_number ?? null, verified_name: p.verified_name ?? null, quality_rating: p.quality_rating ?? null,
      platform_type: detail.platformType, is_on_biz_app: detail.isOnBizApp, messaging_limit: detail.limit,
      status: detail.platformType === "CLOUD_API" ? ("ACTIVE" as const) : ("PENDING_REGISTRATION" as const),
      ...(coexistence && onlyNew?.coexistenceIds.includes(p.id) ? { onboarded_at: new Date().toISOString(), sync_contacts_status: null, sync_history_status: null } : {}),
    };
    if (existing) await run(deps.db.from("connect_numbers").update(row).eq("id", existing.id), "number.update");
    else await run(deps.db.from("connect_numbers").insert({ ...row, organization_id: connection.organization_id, company_id: connection.company_id, phone_number_id: p.id, onboarded_at: new Date().toISOString() }), "number.insert");
  }
  return (list.data ?? []).map((p) => p.id);
}

export async function completeOnboarding(deps: Deps, company: Company, userId: string, raw: unknown, exchange = exchangeCode) {
  const parsed = completeSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Retorno inesperado do cadastro da Meta.");
  const { state, code, data } = parsed.data;
  const sessionId = await consumeSession(deps, company, userId, state);
  const fail = async (error: unknown) => {
    await run(deps.db.from("connect_onboarding_sessions").update({ status: "FAILED", error: (error instanceof Error ? error.message : "erro").slice(0, 300) }).eq("id", sessionId), "session.fail");
  };
  try {
    const token = await exchange(code);
    const graph = deps.graph ? deps.graph(token) : createGraph(token);
    const { info, wabaIds } = await verifyAssets(graph, token, accountIds(data));
    const connections: string[] = [];
    for (const waba of wabaIds) {
      const active = (await deps.db.from("connect_connections").select("*").eq("waba_id", waba).neq("status", "DISCONNECTED").maybeSingle()).data;
      if (active && active.company_id !== company.id) throw new AppError("VALIDATION_ERROR", "Esta conta do WhatsApp já está conectada a outra empresa.");
      const details = await graph<{ name?: string; marketing_messages_onboarding_status?: string }>(waba, { query: { fields: "name" } });
      const marketing = await graph<{ marketing_messages_onboarding_status?: string }>(waba, { query: { fields: "marketing_messages_onboarding_status" } }).catch(() => null);
      const patch = {
        business_id: data.business_id ?? null, name: details.name ?? null, status: "PENDING" as const, last_error: null, token_scopes: info.scopes ?? [],
        token_expires_at: info.expires_at ? new Date(info.expires_at * 1000).toISOString() : null, marketing_status: marketing?.marketing_messages_onboarding_status ?? null,
      };
      const connection = active
        ? await must(deps.db.from("connect_connections").update(patch).eq("id", active.id).select("*").single(), "connection.update")
        : await must(deps.db.from("connect_connections").insert({ ...patch, organization_id: company.organization_id, company_id: company.id, waba_id: waba, created_by: userId }).select("*").single(), "connection.insert");
      await run(deps.db.from("connect_connection_secrets").upsert({ connection_id: connection.id, company_id: company.id, token_encrypted: encrypt(token, secretContext("token", company.id, connection.id)), updated_at: new Date().toISOString() }, { onConflict: "connection_id" }), "secret.save");
      // Inscrever só o nosso app nesta conta: não altera a configuração de outros produtos.
      await graph(`${waba}/subscribed_apps`, { method: "POST" });
      const coexistenceIds = data.is_on_biz_app || parsed.data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" ? (await graph<{ data?: PhoneRow[] }>(`${waba}/phone_numbers`, { query: { fields: "id" } })).data?.map((p) => p.id) ?? [] : [];
      await syncNumbers(deps, graph, connection, { coexistenceIds });
      await run(deps.db.from("connect_connections").update({ status: "CONNECTED", webhooks_subscribed: true, last_checked_at: new Date().toISOString() }).eq("id", connection.id), "connection.ok");
      await audit(deps.db, { organization_id: company.organization_id, company_id: company.id, actor_id: userId, action: active ? "connection.reconnected" : "connection.created", target: connection.id, meta: { waba_id: waba } });
      connections.push(connection.id);
    }
    return { connections };
  } catch (error) {
    await fail(error);
    if (error instanceof GraphError) throw new AppError("META_API_ERROR", `Meta: ${error.message}`);
    throw error;
  }
}

/** Número novo (não Coexistence) precisa de registro com PIN. Nunca chamado para Coexistence. */
export async function registerNumber(deps: Deps, number: PhoneNumber, pin: string) {
  if (number.is_on_biz_app) throw new AppError("VALIDATION_ERROR", "Número em Coexistence não deve ser registrado.");
  if (!/^\d{6}$/.test(pin)) throw new AppError("VALIDATION_ERROR", "O PIN tem 6 dígitos.");
  const graph = await graphForConnection(deps, number.company_id, number.connection_id);
  await graph(`${number.phone_number_id}/register`, { method: "POST", body: { messaging_product: "whatsapp", pin } });
  const detail = await readPhone(graph, number.phone_number_id);
  await run(deps.db.from("connect_numbers").update({ status: detail.platformType === "CLOUD_API" ? "ACTIVE" : "PENDING_REGISTRATION", platform_type: detail.platformType }).eq("id", number.id).eq("company_id", number.company_id), "number.registered");
  await run(deps.db.from("connect_connection_secrets").update({ pin_encrypted: encrypt(pin, secretContext("pin", number.company_id, number.connection_id)) }).eq("connection_id", number.connection_id), "pin");
}

export function syncDeadline(number: Pick<PhoneNumber, "onboarded_at">): Date | null {
  return number.onboarded_at ? new Date(new Date(number.onboarded_at).getTime() + COEXISTENCE_SYNC_HOURS * 3600_000) : null;
}

/** Cada tipo pode ser pedido uma única vez, em até 24 h; contatos antes do histórico. */
export async function requestSync(deps: Deps, number: PhoneNumber, type: "smb_app_state_sync" | "history") {
  const field = type === "history" ? "sync_history" : "sync_contacts";
  if (!number.is_on_biz_app) throw new AppError("VALIDATION_ERROR", "Sincronização só existe para números em Coexistence.");
  if (number[`${field}_status`]) throw new AppError("VALIDATION_ERROR", "Esta sincronização já foi solicitada.");
  const deadline = syncDeadline(number);
  if (!deadline || deadline < (deps.now?.() ?? new Date())) {
    await run(deps.db.from("connect_numbers").update({ [`${field}_status`]: "EXPIRED" } as Partial<PhoneNumber>).eq("id", number.id), "sync.expired");
    throw new AppError("VALIDATION_ERROR", "O prazo de 24 horas acabou. É preciso desconectar e refazer o cadastro.");
  }
  if (type === "history" && !number.sync_contacts_status) throw new AppError("VALIDATION_ERROR", "Sincronize os contatos primeiro.");
  // Reserva antes do POST: a Meta só aceita uma vez.
  const reserved = await deps.db.from("connect_numbers").update({ [`${field}_status`]: "REQUESTED", sync_error: null } as Partial<PhoneNumber>).eq("id", number.id).eq("company_id", number.company_id).is(`${field}_status`, null).select("id").maybeSingle();
  if (!reserved.data) throw new AppError("VALIDATION_ERROR", "Esta sincronização já foi solicitada.");
  try {
    const graph = await graphForConnection(deps, number.company_id, number.connection_id);
    const res = await graph<{ request_id?: string }>(`${number.phone_number_id}/smb_app_data`, { method: "POST", body: { messaging_product: "whatsapp", sync_type: type } });
    await run(deps.db.from("connect_numbers").update({ [`${field}_request_id`]: res.request_id ?? null } as Partial<PhoneNumber>).eq("id", number.id), "sync.id");
  } catch (error) {
    const unsure = error instanceof GraphError && error.ambiguous;
    await run(deps.db.from("connect_numbers").update({ [`${field}_status`]: unsure ? "REQUESTED" : null, sync_error: error instanceof Error ? error.message.slice(0, 300) : "erro" } as Partial<PhoneNumber>).eq("id", number.id), "sync.error");
    throw error instanceof GraphError ? new AppError("META_API_ERROR", `Meta: ${error.message}`) : error;
  }
}

/** Registrar a escolha do cliente de não compartilhar o histórico. */
export async function skipHistory(deps: Deps, number: PhoneNumber) {
  await run(deps.db.from("connect_numbers").update({ sync_history_status: "SKIPPED" }).eq("id", number.id).eq("company_id", number.company_id).is("sync_history_status", null), "sync.skip");
}

export async function diagnose(deps: Deps, connection: Connection) {
  const now = new Date().toISOString();
  try {
    const graph = await graphForConnection(deps, connection.company_id, connection.id);
    const secret = await must(deps.db.from("connect_connection_secrets").select("token_encrypted").eq("connection_id", connection.id).single(), "secret");
    const token = decrypt(secret.token_encrypted, secretContext("token", connection.company_id, connection.id));
    await verifyAssets(graph, token, [connection.waba_id]);
    const apps = await graph<{ data?: Array<{ whatsapp_business_api_data?: { id?: string } }> }>(`${connection.waba_id}/subscribed_apps`);
    const subscribed = (apps.data ?? []).some((a) => a.whatsapp_business_api_data?.id === connectEnv().appId);
    const marketing = await graph<{ marketing_messages_onboarding_status?: string }>(connection.waba_id, { query: { fields: "marketing_messages_onboarding_status" } }).catch(() => null);
    await syncNumbers(deps, graph, connection);
    await run(deps.db.from("connect_connections").update({ status: "CONNECTED", last_error: subscribed ? null : "Aplicativo não inscrito nos webhooks desta conta.", webhooks_subscribed: subscribed, marketing_status: marketing?.marketing_messages_onboarding_status ?? connection.marketing_status, last_checked_at: now }).eq("id", connection.id), "diagnose.ok");
    return { ok: subscribed, message: subscribed ? "Conexão saudável." : "Token válido, mas o app não está inscrito nos webhooks." };
  } catch (error) {
    const auth = (error instanceof GraphError && error.authFailed) || (error instanceof AppError && error.code === "META_AUTH_ERROR");
    const message = error instanceof Error ? error.message.slice(0, 300) : "erro";
    await run(deps.db.from("connect_connections").update({ status: auth ? "REVOKED" : "ERROR", last_error: message, last_checked_at: now }).eq("id", connection.id), "diagnose.fail");
    return { ok: false, message };
  }
}

export async function resubscribe(deps: Deps, connection: Connection) {
  const graph = await graphForConnection(deps, connection.company_id, connection.id);
  await graph(`${connection.waba_id}/subscribed_apps`, { method: "POST" });
  await run(deps.db.from("connect_connections").update({ webhooks_subscribed: true }).eq("id", connection.id), "resubscribe");
}

/** Offboarding: cancela a fila, desinscreve o app e apaga o token. Os ativos continuam do cliente. */
export async function disconnect(deps: Deps, company: Company, connection: Connection, actorId: string | null, reason: string) {
  const numbers = await must(deps.db.from("connect_numbers").select("id").eq("connection_id", connection.id).eq("company_id", company.id), "numbers");
  if (numbers.length) await run(deps.db.from("connect_messages").update({ status: "CANCELLED", error_message: "Conexão encerrada." }).eq("company_id", company.id).eq("status", "QUEUED").in("number_id", numbers.map((n) => n.id)), "cancel.queue");
  let warning: string | null = null;
  try {
    const graph = await graphForConnection(deps, company.id, connection.id);
    await graph(`${connection.waba_id}/subscribed_apps`, { method: "DELETE" });
  } catch {
    warning = "Não foi possível desinscrever na Meta; remova o acesso no Meta Business Suite do cliente.";
  }
  await run(deps.db.from("connect_connection_secrets").delete().eq("connection_id", connection.id).eq("company_id", company.id), "secret.delete");
  await run(deps.db.from("connect_numbers").update({ status: "DISCONNECTED" }).eq("connection_id", connection.id).eq("company_id", company.id), "numbers.off");
  await run(deps.db.from("connect_connections").update({ status: "DISCONNECTED", webhooks_subscribed: false, last_error: warning }).eq("id", connection.id).eq("company_id", company.id), "connection.off");
  await audit(deps.db, { organization_id: company.organization_id, company_id: company.id, actor_id: actorId, actor_label: actorId ? undefined : "Meta", action: "connection.disconnected", target: connection.id, meta: { reason } });
  return { warning };
}
