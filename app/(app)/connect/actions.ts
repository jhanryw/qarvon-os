"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { zonedTimeToUtc } from "@/lib/scheduling/timezone";
import { requirePermission } from "@/lib/auth/require-permission";
import { audit, connectDb, must, run } from "@/lib/connect/db";
import { encrypt } from "@/lib/connect/crypto";
import { connectEnv } from "@/lib/connect/env";
import { deliverNow, enqueueMessage, secretContext, touchConversation } from "@/lib/connect/messaging";
import { abortSession, completeOnboarding, diagnose, disconnect, openSession, registerNumber, requestSync, resubscribe, skipHistory } from "@/lib/connect/onboarding";
import { deleteContact, importContacts, optOut, previewImport, recordEvent, removeSuppression, setConsent, upsertContact } from "@/lib/connect/contacts";
import { buildSendParameters, createTemplate, deleteTemplate, editTemplate, syncTemplates, uploadHeaderMedia } from "@/lib/connect/templates";
import { createCampaign, setCampaignState, startCampaign } from "@/lib/connect/campaigns";
import { saveAutomation, simulateAutomation } from "@/lib/connect/automations";
import { groupSchema, previewSegment } from "@/lib/connect/segments";
import { createApiKey } from "@/lib/connect/api";
import { createEndpoint } from "@/lib/connect/outbound";
import { ensureIntegration, sgaSource, syncMembers } from "@/lib/connect/integrations";
import { retryDead } from "@/lib/connect/webhooks";
import { connectTick } from "@/lib/connect/worker";
import type { Category } from "@/lib/connect/guard";
import { actionMessage, formAction, loadCompany, type ActionContext } from "./server";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const json = (f: FormData, k: string) => { try { return JSON.parse(str(f, k) || "null"); } catch { throw new AppError("VALIDATION_ERROR", "Formulário inválido."); } };
const localToIso = (value: string, timeZone: string) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(value);
  if (!m) throw new AppError("VALIDATION_ERROR", "Data inválida.");
  return zonedTimeToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], timeZone).toISOString();
};
const list = (s: string) => s.split(/[,\n;]/).map((x) => x.trim()).filter(Boolean);
const log = (c: ActionContext, action: string, target?: string) => audit(c.deps.db, { organization_id: c.organizationId, company_id: c.company.id, actor_id: c.profile.id, action, target });

async function own<T extends "connect_connections" | "connect_numbers" | "connect_contacts" | "connect_templates" | "connect_conversations" | "connect_campaigns" | "connect_segments">(c: ActionContext, table: T, id: string) {
  const { data } = await c.deps.db.from(table).select("*").eq("id" as never, id as never).eq("company_id" as never, c.company.id as never).maybeSingle();
  if (!data) throw new AppError("NOT_FOUND", "Registro não encontrado nesta empresa.");
  return data as unknown as import("@/lib/connect/types").ConnectDatabase["public"]["Tables"][T]["Row"];
}

// ─── Empresas e travas ──────────────────────────────────────────────────────
export async function createCompanyAction(form: FormData) {
  let target = "/connect";
  try {
    const { organizationId, profile } = await requirePermission("connect.manage");
    const db = connectDb();
    const clientId = str(form, "client_id") || null;
    let name = str(form, "name");
    if (clientId) {
      const client = (await db.from("connect_companies").select("id").eq("organization_id", organizationId).eq("client_id", clientId).maybeSingle()).data;
      if (client) throw new AppError("VALIDATION_ERROR", "Este cliente já tem uma empresa no Connect.");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora do tipo do Connect
      const row = (await (db as any).from("clients").select("trade_name").eq("id", clientId).eq("organization_id", organizationId).maybeSingle()).data;
      if (!row) throw new AppError("NOT_FOUND", "Cliente não encontrado.");
      name ||= row.trade_name;
    }
    if (!name) throw new AppError("VALIDATION_ERROR", "Informe o nome ou escolha um cliente.");
    const created = await must(db.from("connect_companies").insert({ organization_id: organizationId, client_id: clientId, name }).select("id").single(), "company.create");
    await audit(db, { organization_id: organizationId, company_id: created.id, actor_id: profile.id, action: "company.created" });
    target = `/connect/${created.id}`;
  } catch (error) {
    target = `/connect?erro=${encodeURIComponent(actionMessage(error))}`;
  }
  revalidatePath("/connect", "layout");
  redirect(target);
}

export async function emergencyAllAction(form: FormData) {
  const { organizationId, profile } = await requirePermission("connect.manage");
  const db = connectDb();
  const stop = str(form, "stop") === "1";
  await run(db.from("connect_companies").update({ emergency_stop: stop }).eq("organization_id", organizationId), "emergency.all");
  await audit(db, { organization_id: organizationId, actor_id: profile.id, action: stop ? "emergency.stop_all" : "emergency.release_all" });
  revalidatePath("/connect", "layout");
  redirect(`/connect?ok=${encodeURIComponent(stop ? "Todos os envios foram bloqueados." : "Bloqueio geral removido.")}`);
}

export async function emergencyAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const stop = str(form, "stop") === "1";
    await run(c.deps.db.from("connect_companies").update({ emergency_stop: stop }).eq("id", c.company.id), "emergency");
    await log(c, stop ? "emergency.stop" : "emergency.release");
    return stop ? "Envios bloqueados." : "Bloqueio removido.";
  });
}

export async function saveSettingsAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const v = z.object({
      timezone: z.string().refine((t) => Intl.supportedValuesOf("timeZone").includes(t), "Fuso inválido."),
      send_window_start: z.string().regex(/^\d{2}:\d{2}/), send_window_end: z.string().regex(/^\d{2}:\d{2}/),
      marketing_cap_count: z.coerce.number().int().min(0).max(100), marketing_cap_days: z.coerce.number().int().min(1).max(90),
      message_retention_days: z.union([z.literal(""), z.coerce.number().int().min(30)]), event_retention_days: z.coerce.number().int().min(1).max(365),
    }).safeParse(Object.fromEntries(form));
    if (!v.success) throw new AppError("VALIDATION_ERROR", `Confira o campo ${v.error.issues[0]?.path.join(".")}.`);
    const { normalizePhone } = await import("@/lib/connect/phone");
    await run(c.deps.db.from("connect_companies").update({
      ...v.data, message_retention_days: v.data.message_retention_days === "" ? null : v.data.message_retention_days,
      sending_enabled: form.get("sending_enabled") === "on", test_mode: form.get("test_mode") === "on",
      send_days: form.getAll("send_days").map(Number).filter((d) => d >= 0 && d <= 6),
      test_recipients: list(str(form, "test_recipients")).map((p) => normalizePhone(p)).filter((p): p is string => !!p),
    }).eq("id", c.company.id), "settings");
    await log(c, "settings.updated", `envios=${form.get("sending_enabled") === "on"} teste=${form.get("test_mode") === "on"}`);
  });
}

// ─── Conexões ───────────────────────────────────────────────────────────────
export async function openSignupAction(companyId: string) {
  try {
    const c = await loadCompany(companyId);
    return { ok: true as const, state: await openSession(c.deps, c.company, c.profile.id) };
  } catch (error) { return { ok: false as const, message: actionMessage(error) }; }
}
export async function completeSignupAction(companyId: string, input: unknown) {
  try {
    const c = await loadCompany(companyId);
    await completeOnboarding(c.deps, c.company, c.profile.id, input);
    revalidatePath("/connect", "layout");
    return { ok: true as const, message: "Conta conectada. Confira os números e, em Coexistence, sincronize em até 24 horas." };
  } catch (error) { return { ok: false as const, message: actionMessage(error) }; }
}
export async function abortSignupAction(companyId: string, state: string, info: { status: "CANCELLED" | "FAILED"; step?: string; error?: string }) {
  const c = await loadCompany(companyId);
  await abortSession(c.deps, c.company.id, c.profile.id, state, info);
}

export async function connectionAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const connection = await own(c, "connect_connections", str(form, "id"));
    switch (str(form, "op")) {
      case "diagnose": { const r = await diagnose(c.deps, connection); if (!r.ok) throw new AppError("META_API_ERROR", r.message); return r.message; }
      case "resubscribe": await resubscribe(c.deps, connection); return "Webhooks inscritos.";
      case "templates": return `${await syncTemplates(c.deps, connection)} templates sincronizados.`;
      case "disconnect": {
        if (str(form, "confirm") !== "DESCONECTAR") throw new AppError("VALIDATION_ERROR", "Digite DESCONECTAR para confirmar.");
        return (await disconnect(c.deps, c.company, connection, c.profile.id, "manual")).warning ?? "Conexão encerrada.";
      }
      default: throw new AppError("VALIDATION_ERROR", "Ação inválida.");
    }
  });
}

export async function numberAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const number = await own(c, "connect_numbers", str(form, "id"));
    switch (str(form, "op")) {
      case "contacts": await requestSync(c.deps, number, "smb_app_state_sync"); await log(c, "sync.contacts", number.id); return "Sincronização de contatos solicitada.";
      case "history": await requestSync(c.deps, number, "history"); await log(c, "sync.history", number.id); return "Sincronização de histórico solicitada.";
      case "skip-history": await skipHistory(c.deps, number); return "Histórico não será importado.";
      case "register": await registerNumber(c.deps, number, str(form, "pin")); await log(c, "number.registered", number.id); return "Número registrado.";
      default: throw new AppError("VALIDATION_ERROR", "Ação inválida.");
    }
  });
}

export async function testSendAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const number = await own(c, "connect_numbers", str(form, "number_id"));
    const template = await own(c, "connect_templates", str(form, "template_id"));
    if (template.connection_id !== number.connection_id || template.status !== "APPROVED") throw new AppError("VALIDATION_ERROR", "Escolha um template aprovado desta conta.");
    const { contact } = await upsertContact(c.deps, c.company, { phone: str(form, "phone"), source: "TEST" }, { emit: false });
    const p = buildSendParameters(template, { body: list(str(form, "variables")), headerLink: str(form, "header_link") || undefined }, contact);
    if (!p.ok) throw new AppError("VALIDATION_ERROR", p.reason);
    const r = await enqueueMessage(c.deps, c.company, { numberId: number.id, contact, origin: "TEST", category: template.category as Category, dedupeKey: `test:${crypto.randomUUID()}`, createdBy: c.profile.id, content: { type: "template", name: template.name, language: template.language, components: p.components, preview: p.preview } });
    if (!r.ok) throw new AppError("VALIDATION_ERROR", r.reason);
    const sent = await deliverNow(c.deps, r.message);
    await log(c, "message.test", r.message.id);
    if (sent.status !== "ACCEPTED") throw new AppError("META_API_ERROR", sent.error ?? `Situação: ${sent.status}.`);
    return "Mensagem de teste aceita pela Meta.";
  });
}

export async function retryWebhooksAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => { await retryDead(c.deps, c.company.id); await connectTick(); return "Eventos recolocados na fila."; });
}

// ─── Contatos ───────────────────────────────────────────────────────────────
function contactFields(form: FormData) {
  const opt = (k: string) => str(form, k) || null;
  return {
    phone: opt("phone"), name: opt("name"), relationship_status: opt("relationship_status"), tags: list(str(form, "tags")),
    birth_date: opt("birth_date"), joined_at: opt("joined_at"), due_at: opt("due_at"), unit: opt("unit"), region: opt("region"), consultant: opt("consultant"),
  };
}
export async function saveContactAction(form: FormData) {
  await formAction(form, "connect.use", async (c) => {
    const id = str(form, "id");
    if (id) {
      const current = await own(c, "connect_contacts", id);
      const f = contactFields(form);
      const custom = Object.fromEntries(str(form, "custom").split("\n").map((l) => l.split("=")).filter((p) => p.length === 2 && p[0].trim()).map(([k, v]) => [k.trim(), v.trim()]));
      // Edição direta: substitui tags e campos (o cadastro por API mescla).
      await run(c.deps.db.from("connect_contacts").update({ name: f.name, relationship_status: f.relationship_status, tags: f.tags, birth_date: f.birth_date, joined_at: f.joined_at, due_at: f.due_at, unit: f.unit, region: f.region, consultant: f.consultant, custom_fields: custom }).eq("id", current.id), "contact.edit");
    } else await upsertContact(c.deps, c.company, { ...contactFields(form), source: "MANUAL" });
  });
}
export async function consentAction(form: FormData) {
  await formAction(form, "connect.use", async (c) => {
    const contact = await own(c, "connect_contacts", str(form, "id"));
    const purpose = str(form, "purpose") === "UTILITY" ? "UTILITY" : "MARKETING";
    const granted = str(form, "granted") === "1";
    if (!granted && purpose === "MARKETING") await optOut(c.deps, c.company, contact, "PAINEL");
    else {
      const evidence = str(form, "evidence");
      if (granted && evidence.length < 3) throw new AppError("VALIDATION_ERROR", "Registre como a autorização foi obtida.");
      await setConsent(c.deps, c.company, contact, purpose, granted, "PAINEL", evidence || undefined, c.profile.id);
      // Reativação manual e documentada remove a supressão.
      if (granted && purpose === "MARKETING") for (const i of [contact.phone, contact.bsuid]) if (i) await removeSuppression(c.deps, c.company, i);
    }
    await log(c, `consent.${granted ? "granted" : "revoked"}.${purpose.toLowerCase()}`, contact.id);
  });
}
export async function eventAction(form: FormData) {
  await formAction(form, "connect.use", async (c) => {
    const contact = await own(c, "connect_contacts", str(form, "id"));
    const amount = Number(str(form, "amount").replace(",", "."));
    await recordEvent(c.deps, c.company, contact, { type: str(form, "type"), data: amount > 0 ? { amount } : contact.due_at ? { due_at: contact.due_at } : {} });
    return "Evento registrado.";
  });
}
export async function deleteContactAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const contact = await own(c, "connect_contacts", str(form, "id"));
    if (str(form, "confirm") !== "EXCLUIR") throw new AppError("VALIDATION_ERROR", "Digite EXCLUIR para confirmar.");
    await deleteContact(c.deps, c.company, contact.id);
    await log(c, "contact.deleted", contact.id);
    return "Contato e histórico excluídos.";
  });
}
export async function previewImportAction(csv: string) {
  await requirePermission("connect.manage");
  const p = previewImport(csv.slice(0, 2_000_000));
  return { valid: p.valid, invalid: p.invalid, duplicates: p.duplicates, sample: p.rows.slice(0, 8).map((r) => ({ line: r.line, text: r.error ?? `${r.input?.phone} ${r.input?.name ?? ""}`, ok: !!r.input })) };
}
export async function importAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const csv = str(form, "csv");
    if (!csv || csv.length > 2_000_000) throw new AppError("VALIDATION_ERROR", "Selecione um CSV de até 2 MB.");
    const marketing = form.get("marketing") === "on", utility = form.get("utility") === "on";
    const evidence = str(form, "evidence");
    if ((marketing || utility) && evidence.length < 10) throw new AppError("VALIDATION_ERROR", "Descreva como a autorização foi obtida (mínimo 10 caracteres).");
    const r = await importContacts(c.deps, c.company, csv, { marketing, utility, evidence: marketing || utility ? evidence : "" }, c.profile.id);
    await log(c, "contacts.imported", `${r.created} novos, ${r.updated} atualizados`);
    return `${r.created} novos, ${r.updated} atualizados, ${r.failed} com erro, ${r.duplicates} duplicados no arquivo.`;
  });
}

// ─── Templates ──────────────────────────────────────────────────────────────
export async function saveTemplateAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const connection = await own(c, "connect_connections", str(form, "connection_id"));
    const input = json(form, "definition") as Record<string, unknown>;
    const file = form.get("media");
    const format = str(form, "header_format");
    if ((format === "IMAGE" || format === "DOCUMENT") && file instanceof File && file.size) {
      input.header = { format, handle: await uploadHeaderMedia(c.deps, connection, { name: file.name, type: file.type, bytes: await file.arrayBuffer() }) };
    }
    const id = str(form, "id");
    if (id) await editTemplate(c.deps, connection, await own(c, "connect_templates", id), input);
    else await createTemplate(c.deps, connection, input);
    await log(c, id ? "template.edited" : "template.created", String(input.name));
    return "Template enviado para análise da Meta.";
  });
}
export async function templateAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const template = await own(c, "connect_templates", str(form, "id"));
    if (str(form, "op") === "delete") {
      await deleteTemplate(c.deps, await own(c, "connect_connections", template.connection_id), template);
      await log(c, "template.deleted", template.name);
      return "Template excluído na Meta.";
    }
    await run(c.deps.db.from("connect_templates").update({ archived_at: template.archived_at ? null : new Date().toISOString() }).eq("id", template.id), "template.archive");
    return template.archived_at ? "Restaurado." : "Arquivado aqui (continua na Meta).";
  });
}

// ─── Segmentos e campanhas ──────────────────────────────────────────────────
export async function saveSegmentAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const name = str(form, "name");
    const definition = groupSchema.safeParse(json(form, "definition"));
    if (!name || !definition.success) throw new AppError("VALIDATION_ERROR", "Informe nome e regras válidas.");
    const id = str(form, "id");
    let segment = id ? await own(c, "connect_segments", id) : null;
    const base = { name, kind: (str(form, "kind") === "STATIC" ? "STATIC" : "DYNAMIC") as "STATIC" | "DYNAMIC", definition: definition.data as never };
    segment = segment
      ? await must(c.deps.db.from("connect_segments").update(base).eq("id", segment.id).select("*").single(), "segment.update")
      : await must(c.deps.db.from("connect_segments").insert({ ...base, organization_id: c.organizationId, company_id: c.company.id }).select("*").single(), "segment.create");
    if (segment.kind === "STATIC") {
      const { segmentContacts } = await import("@/lib/connect/segments");
      const members = (await segmentContacts(c.deps.db, { ...segment, kind: "DYNAMIC" })).map((x) => x.id);
      await run(c.deps.db.from("connect_segments").update({ member_ids: members }).eq("id", segment.id), "segment.freeze");
    }
    const p = await previewSegment(c.deps.db, (await own(c, "connect_segments", segment.id)));
    return `Segmento salvo: ${p.total} contatos, ${p.marketingEligible} elegíveis para marketing.`;
  });
}
export async function excludeFromSegmentAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const segment = await own(c, "connect_segments", str(form, "id"));
    await run(c.deps.db.from("connect_segments").update({ excluded_ids: [...new Set([...segment.excluded_ids, str(form, "contact_id")])] }).eq("id", segment.id), "segment.exclude");
    return "Contato excluído do segmento.";
  });
}

export async function createCampaignAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const n = (k: string) => (str(form, k) ? Number(str(form, k).replace(",", ".")) : null);
    const scheduled = str(form, "scheduled_at");
    const campaign = await createCampaign(c.deps, c.company, {
      name: str(form, "name"), number_id: str(form, "number_id"), template_id: str(form, "template_id"), segment_id: str(form, "segment_id"), channel: str(form, "channel") || "CLOUD",
      variables: { body: str(form, "variables").split("\n").map((x) => x.trim()).filter(Boolean), headerLink: str(form, "header_link") || undefined, buttonParams: list(str(form, "button_params")) },
      scheduled_at: scheduled ? localToIso(scheduled, c.company.timezone) : null,
      max_recipients: n("max_recipients") ?? 1000, max_budget: n("max_budget"), unit_cost: n("unit_cost"),
    }, c.profile.id);
    await log(c, "campaign.created", campaign.id);
    return "Rascunho salvo. Revise a estimativa e inicie quando quiser.";
  });
}
export async function campaignAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const campaign = await own(c, "connect_campaigns", str(form, "id"));
    const op = str(form, "op") as "start" | "pause" | "resume" | "cancel";
    if (op === "start") {
      if (form.get("confirm") !== "on") throw new AppError("VALIDATION_ERROR", "Marque a confirmação para iniciar.");
      const r = await startCampaign(c.deps, c.company, campaign.id);
      await log(c, "campaign.started", campaign.id);
      return `${r.recipients} destinatários na fila (${r.status === "SCHEDULED" ? "programada" : "em processamento"}).`;
    }
    await setCampaignState(c.deps, c.company, campaign.id, op);
    await log(c, `campaign.${op}`, campaign.id);
    return "Campanha atualizada.";
  });
}

// ─── Automações ─────────────────────────────────────────────────────────────
export async function saveAutomationAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const a = await saveAutomation(c.deps, c.company, { id: str(form, "id") || undefined, name: str(form, "name"), definition: json(form, "definition") }, c.profile.id);
    await log(c, "automation.saved", a.id);
    return "Fluxo salvo desativado. Simule antes de ligar.";
  });
}
export async function automationAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const id = str(form, "id");
    if (str(form, "op") === "simulate") {
      const contact = await own(c, "connect_contacts", str(form, "contact_id"));
      const steps = await simulateAutomation(c.deps, c.company, id, contact);
      return `Simulação: ${steps.map((s) => (s as { result?: string }).result).join(" → ") || "nenhum passo"}`.slice(0, 600);
    }
    const active = str(form, "op") === "activate";
    const r = await c.deps.db.from("connect_automations").update({ active }).eq("id", id).eq("company_id", c.company.id).select("id").maybeSingle();
    if (!r.data) throw new AppError("NOT_FOUND", "Automação não encontrada.");
    await log(c, active ? "automation.activated" : "automation.deactivated", id);
    return active ? "Automação ligada." : "Automação desligada.";
  });
}

// ─── Atendimento ────────────────────────────────────────────────────────────
export async function replyAction(form: FormData) {
  await formAction(form, "connect.use", async (c) => {
    const conv = await own(c, "connect_conversations", str(form, "id"));
    const contact = await own(c, "connect_contacts", conv.contact_id);
    const templateId = str(form, "template_id");
    const base = { numberId: conv.number_id, contact, origin: "INBOX" as const, dedupeKey: `inbox:${str(form, "nonce")}`, createdBy: c.profile.id };
    let r;
    if (templateId) {
      const t = await own(c, "connect_templates", templateId);
      const p = buildSendParameters(t, { body: list(str(form, "variables")) }, contact);
      if (!p.ok) throw new AppError("VALIDATION_ERROR", p.reason);
      r = await enqueueMessage(c.deps, c.company, { ...base, category: t.category as Category, content: { type: "template", name: t.name, language: t.language, components: p.components, preview: p.preview } });
    } else {
      const body = str(form, "body");
      if (!body) throw new AppError("VALIDATION_ERROR", "Escreva a mensagem.");
      r = await enqueueMessage(c.deps, c.company, { ...base, category: "SERVICE", content: { type: "text", body } });
    }
    if (!r.ok) throw new AppError("VALIDATION_ERROR", r.reason);
    await touchConversation(c.deps, r.message, { humanUntil: new Date(Date.now() + 12 * 3600_000) });
    await run(c.deps.db.from("connect_conversations").update({ unread: 0 }).eq("id", conv.id), "reply.read");
    await run(c.deps.db.from("connect_messages").update({ status: "CANCELLED", error_message: "Atendente assumiu a conversa." }).eq("company_id", c.company.id).eq("contact_id", contact.id).eq("status", "QUEUED").in("origin", ["AI", "AUTOMATION"]), "reply.cancel");
    const sent = await deliverNow(c.deps, r.message);
    if (sent.status === "FAILED" || sent.status === "CANCELLED") throw new AppError("META_API_ERROR", sent.error ?? "Falha no envio.");
    return sent.status === "ACCEPTED" ? "Enviada." : sent.status === "UNKNOWN" ? "Envio incerto: confira no celular antes de repetir." : "Na fila.";
  });
}
export async function conversationAction(form: FormData) {
  await formAction(form, "connect.use", async (c) => {
    const conv = await own(c, "connect_conversations", str(form, "id"));
    const update = async (patch: Partial<typeof conv>) => run(c.deps.db.from("connect_conversations").update(patch).eq("id", conv.id), "conversation");
    switch (str(form, "op")) {
      case "note": {
        const body = str(form, "body");
        if (!body) throw new AppError("VALIDATION_ERROR", "Escreva a observação.");
        await run(c.deps.db.from("connect_notes").insert({ organization_id: c.organizationId, company_id: c.company.id, conversation_id: conv.id, author_id: c.profile.id, body: body.slice(0, 4000) }), "note");
        return "Observação salva.";
      }
      case "labels": await update({ labels: list(str(form, "labels")).slice(0, 10) }); return "Etiquetas salvas.";
      case "assign": await update({ assigned_to: str(form, "assigned_to") || null }); return "Responsável atualizado.";
      case "human": await update({ human_until: new Date(Date.now() + 7 * 86_400_000).toISOString() }); return "Atendimento humano: robô e IA pausados.";
      case "bot": await update({ human_until: null, ai_paused: false }); return "Automação liberada.";
      case "ai-off": await update({ ai_paused: true }); return "IA pausada neste contato.";
      case "read": await update({ unread: 0 }); return "Marcada como lida.";
      case "close": await update({ status: "CLOSED", unread: 0 }); return "Conversa encerrada.";
      default: throw new AppError("VALIDATION_ERROR", "Ação inválida.");
    }
  });
}

// ─── Integrações ────────────────────────────────────────────────────────────
/** Segredos exibidos uma única vez: voltam no retorno da ação, nunca pela URL. */
export async function createKeyAction(companyId: string, name: string, scopes: string[]) {
  try {
    const c = await loadCompany(companyId);
    const key = await createApiKey(c.deps, c.company, name, scopes, c.profile.id);
    await log(c, "apikey.created", name);
    revalidatePath("/connect", "layout");
    return { ok: true as const, secret: key };
  } catch (error) { return { ok: false as const, message: actionMessage(error) }; }
}
export async function createEndpointAction(companyId: string, url: string, events: string[]) {
  try {
    const c = await loadCompany(companyId);
    const r = await createEndpoint(c.deps, c.company, url, events);
    await log(c, "endpoint.created", r.id);
    revalidatePath("/connect", "layout");
    return { ok: true as const, secret: r.secret };
  } catch (error) { return { ok: false as const, message: actionMessage(error) }; }
}
export async function revokeAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const id = str(form, "id");
    if (str(form, "kind") === "endpoint") await run(c.deps.db.from("connect_outbound_endpoints").delete().eq("id", id).eq("company_id", c.company.id), "endpoint.delete");
    else await run(c.deps.db.from("connect_api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("company_id", c.company.id), "key.revoke");
    await log(c, `${str(form, "kind")}.revoked`, id);
    return "Revogado.";
  });
}
export async function sgaSyncAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const r = await syncMembers(c.deps, c.company, await ensureIntegration(c.deps, c.company, "SGA"), sgaSource());
    if (r.error) throw new AppError("CONFIGURATION_ERROR", r.error);
    return `${r.received} registros.`;
  });
}
export async function saveAiAction(form: FormData) {
  await formAction(form, "connect.manage", async (c) => {
    const provider = str(form, "provider") === "openai_compatible" ? "openai_compatible" : "anthropic";
    const base = str(form, "base_url") || null;
    if (provider === "openai_compatible") (await import("@/lib/connect/outbound")).assertPublicUrl(base ?? "");
    const enabled = form.get("enabled") === "on";
    if (enabled && !str(form, "model")) throw new AppError("VALIDATION_ERROR", "Informe o modelo antes de ligar a IA.");
    await run(c.deps.db.from("connect_ai_settings").upsert({
      company_id: c.company.id, organization_id: c.organizationId, enabled, auto_reply: form.get("auto_reply") === "on", provider, base_url: base,
      model: str(form, "model") || null, prompt: str(form, "prompt").slice(0, 4000) || null, knowledge: str(form, "knowledge").slice(0, 20000) || null,
      monthly_token_limit: Math.max(0, Number(str(form, "monthly_token_limit")) || 0), handoff_minutes: Math.min(10080, Math.max(5, Number(str(form, "handoff_minutes")) || 720)),
    }, { onConflict: "company_id" }), "ai.save");
    const apiKey = str(form, "api_key");
    if (apiKey) {
      if (!connectEnv().encryptionKey) throw new AppError("CONFIGURATION_ERROR", "CONNECT_ENCRYPTION_KEY ausente.");
      await run(c.deps.db.from("connect_ai_secrets").upsert({ company_id: c.company.id, api_key_encrypted: encrypt(apiKey, secretContext("ai", c.company.id, c.company.id)) }, { onConflict: "company_id" }), "ai.key");
    }
    await log(c, "ai.updated", `ligada=${enabled}`);
  });
}
