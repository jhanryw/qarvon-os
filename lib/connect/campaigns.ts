// Campanhas. Criar não dispara nada: só startCampaign coloca em movimento, e cada destinatário é revalidado.
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run, fetchAll } from "@/lib/connect/db";
import { enqueueMessage, type Deps } from "@/lib/connect/messaging";
import { segmentContacts } from "@/lib/connect/segments";
import { buildSendParameters, variableMapSchema } from "@/lib/connect/templates";
import type { Category } from "@/lib/connect/guard";
import type { Campaign, Company, Recipient, Template } from "@/lib/connect/types";

export const campaignSchema = z.object({
  name: z.string().trim().min(2).max(120),
  number_id: z.string().uuid(),
  template_id: z.string().uuid(),
  segment_id: z.string().uuid(),
  channel: z.enum(["CLOUD", "MARKETING"]).default("CLOUD"),
  variables: variableMapSchema.default({ body: [], buttonParams: [] }),
  scheduled_at: z.string().datetime({ offset: true }).nullish(),
  max_recipients: z.number().int().min(1).max(200_000).default(1000),
  max_budget: z.number().min(0).nullish(),
  unit_cost: z.number().min(0).nullish(),
}).refine((v) => v.max_budget == null || (v.unit_cost ?? 0) > 0, "Para limitar o orçamento, informe o custo estimado por mensagem.");

export const budgetCap = (c: Pick<Campaign, "max_recipients" | "max_budget" | "unit_cost">) =>
  c.max_budget != null && c.unit_cost ? Math.min(c.max_recipients, Math.floor(Number(c.max_budget) / Number(c.unit_cost) + 1e-9)) : c.max_recipients;

/** Regras de template/canal. Sem troca silenciosa de API: se o canal não puder ser usado, recusa. */
export async function checkCampaignAssets(deps: Deps, companyId: string, c: { number_id: string; template_id: string; channel: "CLOUD" | "MARKETING" }) {
  const number = (await deps.db.from("connect_numbers").select("*").eq("id", c.number_id).eq("company_id", companyId).maybeSingle()).data;
  const template = (await deps.db.from("connect_templates").select("*").eq("id", c.template_id).eq("company_id", companyId).maybeSingle()).data;
  if (!number || !template) throw new AppError("NOT_FOUND", "Número ou template não encontrado.");
  if (number.status !== "ACTIVE") throw new AppError("VALIDATION_ERROR", "O número não está ativo.");
  if (number.connection_id !== template.connection_id) throw new AppError("VALIDATION_ERROR", "O template pertence a outra conta do WhatsApp.");
  if (template.status !== "APPROVED" || template.archived_at) throw new AppError("VALIDATION_ERROR", "Selecione um template aprovado.");
  if (c.channel === "MARKETING") {
    const connection = await must(deps.db.from("connect_connections").select("marketing_status").eq("id", number.connection_id).eq("company_id", companyId).single(), "connection");
    if (template.category !== "MARKETING") throw new AppError("VALIDATION_ERROR", "A Marketing Messages API só aceita templates de marketing.");
    if (connection.marketing_status !== "ONBOARDED") throw new AppError("VALIDATION_ERROR", "A conta ainda não aderiu à Marketing Messages API.");
    if (number.is_on_biz_app) throw new AppError("VALIDATION_ERROR", "Suporte da Marketing Messages API a números em Coexistence não é documentado; use a Cloud API.");
  }
  return { number, template };
}

async function load(deps: Deps, company: Company, id: string) {
  const c = (await deps.db.from("connect_campaigns").select("*").eq("id", id).eq("company_id", company.id).maybeSingle()).data;
  if (!c) throw new AppError("NOT_FOUND", "Campanha não encontrada.");
  return c;
}

export async function createCampaign(deps: Deps, company: Company, input: unknown, userId: string) {
  const parsed = campaignSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Campanha inválida.");
  await checkCampaignAssets(deps, company.id, parsed.data);
  return must(deps.db.from("connect_campaigns").insert({ ...parsed.data, organization_id: company.organization_id, company_id: company.id, created_by: userId }).select("*").single(), "campaign.create");
}

export async function estimateCampaign(deps: Deps, company: Company, id: string) {
  const c = await load(deps, company, id);
  const { template } = await checkCampaignAssets(deps, company.id, c);
  const segment = await must(deps.db.from("connect_segments").select("*").eq("id", c.segment_id!).eq("company_id", company.id).single(), "segment");
  const list = await segmentContacts(deps.db, segment);
  const marketing = template.category === "MARKETING";
  const eligible = list.filter((x) => (marketing ? x.consent_marketing && !x.opted_out_at : x.consent_utility) && buildSendParameters(template, c.variables, x).ok);
  const planned = Math.min(eligible.length, budgetCap(c));
  const sample = eligible[0] ? buildSendParameters(template, c.variables, eligible[0]) : null;
  return { segment: list.length, eligible: eligible.length, planned, estimatedCost: c.unit_cost != null ? Math.round(planned * Number(c.unit_cost) * 100) / 100 : null, preview: sample?.ok ? sample.preview : null };
}

/** Confirmação explícita do operador. Monta a lista de destinatários e libera o processamento. */
export async function startCampaign(deps: Deps, company: Company, id: string) {
  const c = await load(deps, company, id);
  if (c.status !== "DRAFT") throw new AppError("VALIDATION_ERROR", "Só um rascunho pode ser iniciado.");
  if (!company.sending_enabled || company.emergency_stop) throw new AppError("VALIDATION_ERROR", "Envios estão desativados para esta empresa.");
  await checkCampaignAssets(deps, company.id, c);
  const segment = await must(deps.db.from("connect_segments").select("*").eq("id", c.segment_id!).eq("company_id", company.id).single(), "segment");
  const list = (await segmentContacts(deps.db, segment)).slice(0, budgetCap(c));
  if (!list.length) throw new AppError("VALIDATION_ERROR", "Nenhum destinatário (confira o segmento, o limite e o orçamento).");
  for (let i = 0; i < list.length; i += 500) {
    await run(deps.db.from("connect_campaign_recipients").upsert(
      list.slice(i, i + 500).map((x) => ({ organization_id: company.organization_id, company_id: company.id, campaign_id: c.id, contact_id: x.id })),
      { onConflict: "campaign_id,contact_id", ignoreDuplicates: true },
    ), "recipients");
  }
  const future = c.scheduled_at && new Date(c.scheduled_at) > (deps.now?.() ?? new Date());
  const updated = await deps.db.from("connect_campaigns").update({ status: future ? "SCHEDULED" : "PROCESSING", recipient_count: list.length, started_at: future ? null : new Date().toISOString() })
    .eq("id", c.id).eq("company_id", company.id).eq("status", "DRAFT").select("status").maybeSingle();
  if (!updated.data) throw new AppError("VALIDATION_ERROR", "A campanha mudou de estado. Atualize a página.");
  return { status: updated.data.status, recipients: list.length };
}

export async function setCampaignState(deps: Deps, company: Company, id: string, action: "pause" | "resume" | "cancel") {
  const c = await load(deps, company, id);
  const from = { pause: ["PROCESSING", "SCHEDULED"], resume: ["PAUSED"], cancel: ["DRAFT", "SCHEDULED", "PROCESSING", "PAUSED"] }[action];
  if (!from.includes(c.status)) throw new AppError("VALIDATION_ERROR", "Ação não disponível neste estado.");
  const status = action === "pause" ? "PAUSED" : action === "cancel" ? "CANCELLED" : c.scheduled_at && new Date(c.scheduled_at) > new Date() ? "SCHEDULED" : "PROCESSING";
  await run(deps.db.from("connect_campaigns").update({ status, ...(action === "cancel" ? { finished_at: new Date().toISOString() } : {}) }).eq("id", id).eq("company_id", company.id), "campaign.state");
  if (action === "cancel") {
    await run(deps.db.from("connect_campaign_recipients").update({ status: "CANCELLED" }).eq("campaign_id", id).eq("company_id", company.id).eq("status", "PENDING"), "cancel.recipients");
    await run(deps.db.from("connect_messages").update({ status: "CANCELLED" }).eq("campaign_id", id).eq("company_id", company.id).eq("status", "QUEUED"), "cancel.messages");
  }
}

/** Um ciclo: ativa agendadas, enfileira um lote por campanha e encerra as concluídas. */
export async function processCampaigns(deps: Deps, batch = 200) {
  const now = (deps.now?.() ?? new Date()).toISOString();
  await run(deps.db.from("connect_campaigns").update({ status: "PROCESSING", started_at: now }).eq("status", "SCHEDULED").lte("scheduled_at", now), "campaign.due");
  const active = await must(deps.db.from("connect_campaigns").select("*").eq("status", "PROCESSING").order("started_at").limit(50), "campaign.active");
  for (const c of active) {
    const company = await must(deps.db.from("connect_companies").select("*").eq("id", c.company_id).single(), "company");
    if (!company.sending_enabled || company.emergency_stop) continue;
    let template: Template;
    try {
      template = (await checkCampaignAssets(deps, company.id, c)).template;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await run(deps.db.from("connect_campaigns").update({ status: "PAUSED", last_error: error.message }).eq("id", c.id), "campaign.pause");
      continue;
    }
    const pending = await must(deps.db.from("connect_campaign_recipients").select("*").eq("campaign_id", c.id).eq("status", "PENDING").limit(batch), "pending");
    if (pending.length) {
      const contacts = await must(deps.db.from("connect_contacts").select("*").eq("company_id", c.company_id).in("id", pending.map((r) => r.contact_id)), "contacts");
      const byId = new Map(contacts.map((x) => [x.id, x]));
      for (const r of pending) await enqueueRecipient(deps, company, c, template, r, byId.get(r.contact_id));
      continue;
    }
    const open = await deps.db.from("connect_messages").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).in("status", ["QUEUED", "SENDING"]);
    if (!open.error && open.count === 0) await run(deps.db.from("connect_campaigns").update({ status: "COMPLETED", finished_at: now }).eq("id", c.id).eq("status", "PROCESSING"), "campaign.done");
  }
}

async function enqueueRecipient(deps: Deps, company: Company, c: Campaign, template: Template, r: Recipient, contact: Awaited<ReturnType<typeof segmentContacts>>[number] | undefined) {
  const mark = (patch: Partial<Recipient>) => run(deps.db.from("connect_campaign_recipients").update(patch).eq("campaign_id", r.campaign_id).eq("contact_id", r.contact_id).eq("status", "PENDING"), "recipient");
  if (!contact) return mark({ status: "SKIPPED", skip_reason: "Contato removido." });
  const params = buildSendParameters(template, c.variables, contact);
  if (!params.ok) return mark({ status: "SKIPPED", skip_reason: params.reason });
  const result = await enqueueMessage(deps, company, {
    numberId: c.number_id, contact, origin: "CAMPAIGN", category: template.category as Category, channel: c.channel, campaignId: c.id,
    dedupeKey: `campaign:${c.id}:${contact.id}`,
    content: { type: "template", name: template.name, language: template.language, components: params.components, preview: params.preview },
  });
  return mark(result.ok ? { status: "ENQUEUED", message_id: result.message.id } : { status: "SKIPPED", skip_reason: result.reason });
}

export async function campaignReport(deps: Deps, companyId: string, campaignId: string) {
  const messages = await fetchAll<{ status: string; accepted_at: string | null; delivered_at: string | null; read_at: string | null }>(
    (a, b) => deps.db.from("connect_messages").select("status,accepted_at,delivered_at,read_at").eq("company_id", companyId).eq("campaign_id", campaignId).order("id").range(a, b));
  const skipped = await deps.db.from("connect_campaign_recipients").select("contact_id", { count: "exact", head: true }).eq("company_id", companyId).eq("campaign_id", campaignId).eq("status", "SKIPPED");
  return {
    queued: messages.filter((m) => m.status === "QUEUED" || m.status === "SENDING").length,
    accepted: messages.filter((m) => m.accepted_at).length, delivered: messages.filter((m) => m.delivered_at).length, read: messages.filter((m) => m.read_at).length,
    failed: messages.filter((m) => m.status === "FAILED").length, unknown: messages.filter((m) => m.status === "UNKNOWN").length, skipped: skipped.count ?? 0,
  };
}
