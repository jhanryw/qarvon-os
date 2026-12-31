// Automações: gatilho → condições → espera → ações. Persistentes, versionadas, idempotentes e sem IA.
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { must, run, fetchAll } from "@/lib/connect/db";
import { enqueueMessage, type Deps } from "@/lib/connect/messaging";
import { STEP_TYPES, TRIGGERS } from "@/lib/connect/catalog";
import { groupSchema, matches } from "@/lib/connect/segments";
import { buildSendParameters, variableMapSchema } from "@/lib/connect/templates";
import { queueDelivery } from "@/lib/connect/outbound";
import type { Category } from "@/lib/connect/guard";
import type { AutomationRun, Automation, Company, Contact, Json } from "@/lib/connect/types";

export { STEP_TYPES, TRIGGERS };
export const MAX_DEPTH = 3;

const stepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("wait"), minutes: z.number().int().min(1).max(525_600) }),
  z.object({ type: z.literal("condition"), filter: groupSchema }),
  z.object({ type: z.literal("send_template"), numberId: z.string().uuid(), templateId: z.string().uuid(), variables: variableMapSchema.default({ body: [], buttonParams: [] }) }),
  z.object({ type: z.literal("send_text"), numberId: z.string().uuid(), body: z.string().min(1).max(4096) }),
  z.object({ type: z.literal("add_tag"), tag: z.string().min(1).max(60) }),
  z.object({ type: z.literal("remove_tag"), tag: z.string().min(1).max(60) }),
  z.object({ type: z.literal("update_field"), field: z.string().regex(/^(relationship_status|custom\.\w{1,60})$/), value: z.string().max(500) }),
  z.object({ type: z.literal("notify_team"), message: z.string().min(1).max(300) }),
  z.object({ type: z.literal("webhook"), endpointId: z.string().uuid() }),
  z.object({ type: z.literal("handoff") }),
  z.object({ type: z.literal("end") }),
]);
export type Step = z.output<typeof stepSchema>;
export const definitionSchema = z.object({
  trigger: z.object({
    type: z.enum(Object.keys(TRIGGERS) as [keyof typeof TRIGGERS]),
    days: z.number().int().min(-365).max(3650).default(0),        // vencimento: dias ANTES; adesão: dias depois; inatividade: dias sem compra
    event: z.string().max(64).optional(),                          // nome do evento externo
    time: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),     // gatilhos por data
    weekdays: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5, 6]),
  }),
  filter: groupSchema.optional(),
  steps: z.array(stepSchema).min(1).max(30),
});
export type Definition = z.output<typeof definitionSchema>;

export async function saveAutomation(deps: Deps, company: Company, input: { id?: string; name: string; definition: unknown }, userId: string) {
  const parsed = definitionSchema.safeParse(input.definition);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", `Fluxo inválido: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`);
  const name = input.name.trim();
  if (name.length < 2) throw new AppError("VALIDATION_ERROR", "Dê um nome à automação.");
  const definition = parsed.data as unknown as Json;
  let automation: Automation;
  if (input.id) {
    const current = (await deps.db.from("connect_automations").select("*").eq("id", input.id).eq("company_id", company.id).maybeSingle()).data;
    if (!current) throw new AppError("NOT_FOUND", "Automação não encontrada.");
    // Alterar o fluxo desativa: quem ligar de novo confere a versão nova. Execuções em curso seguem na versão antiga.
    automation = await must(deps.db.from("connect_automations").update({ name, definition, version: current.version + 1, active: false }).eq("id", current.id).select("*").single(), "automation.update");
  } else {
    automation = await must(deps.db.from("connect_automations").insert({ organization_id: company.organization_id, company_id: company.id, name, definition, active: false }).select("*").single(), "automation.create");
  }
  await run(deps.db.from("connect_automation_versions").insert({ automation_id: automation.id, company_id: company.id, version: automation.version, definition, created_by: userId }), "automation.version");
  return automation;
}

async function createRun(deps: Deps, a: Automation, contactId: string, key: string, context: Record<string, Json>, depth: number, simulated = false) {
  const { error } = await deps.db.from("connect_automation_runs").insert({
    organization_id: a.organization_id, company_id: a.company_id, automation_id: a.id, version: a.version, contact_id: contactId,
    dedupe_key: key, context, depth, simulated, next_run_at: (deps.now?.() ?? new Date()).toISOString(),
  });
  if (error && error.code !== "23505") throw new AppError("DATABASE_ERROR", "Falha ao criar execução.", error);
  return !error;
}

export async function startRunsForEvent(deps: Deps, company: Company, event: { type: string; contactId: string; key: string; data?: Record<string, Json>; depth?: number }) {
  const depth = event.depth ?? 0;
  if (depth >= MAX_DEPTH) return 0;
  const list = await must(deps.db.from("connect_automations").select("*").eq("company_id", company.id).eq("active", true), "automations");
  let started = 0;
  for (const a of list) {
    const def = definitionSchema.safeParse(a.definition).data;
    if (!def) continue;
    const t = def.trigger;
    if (!(t.type === event.type || (t.type === "webhook" && t.event === event.type))) continue;
    if (await createRun(deps, a, event.contactId, event.key, event.data ?? {}, depth)) started++;
  }
  return started;
}

/** Simulação: percorre o fluxo com um contato real sem enviar, alterar ou chamar nada. */
export async function simulateAutomation(deps: Deps, company: Company, automationId: string, contact: Contact): Promise<Json[]> {
  const a = (await deps.db.from("connect_automations").select("*").eq("id", automationId).eq("company_id", company.id).maybeSingle()).data;
  if (!a) throw new AppError("NOT_FOUND", "Automação não encontrada.");
  const key = `sim:${contact.id}:${Date.now()}`;
  await createRun(deps, a, contact.id, key, {}, 0, true);
  const created = await must(deps.db.from("connect_automation_runs").update({ status: "RUNNING" }).eq("automation_id", a.id).eq("dedupe_key", key).select("*").single(), "sim");
  await executeRun(deps, created);
  return (await must(deps.db.from("connect_automation_runs").select("log").eq("id", created.id).single(), "sim.log")).log;
}

/** Lembrete de vencimento: confere o estado ATUAL antes de enviar. */
async function stillDue(deps: Deps, contact: Contact, dueAt: string): Promise<string | null> {
  if (contact.due_at !== dueAt) return "O vencimento mudou.";
  if (contact.cancelled_at) return "Cadastro cancelado.";
  const paid = await must(deps.db.from("connect_contact_events").select("data").eq("company_id", contact.company_id).eq("contact_id", contact.id).eq("type", "payment.confirmed").order("occurred_at", { ascending: false }).limit(20), "paid");
  if (paid.some((e) => e.data.due_at === dueAt)) return "Pagamento já confirmado.";
  if (contact.source === "SGA") {
    const live = await deps.db.from("connect_integrations").select("status").eq("company_id", contact.company_id).eq("kind", "SGA").maybeSingle();
    if (live.data?.status !== "ACTIVE") return "Situação do pagamento no SGA não pode ser confirmada (conector não homologado).";
  }
  return null;
}

export async function executeRun(deps: Deps, r: AutomationRun): Promise<void> {
  const now = () => deps.now?.() ?? new Date();
  const log = [...r.log];
  const save = (patch: Partial<AutomationRun>) => run(deps.db.from("connect_automation_runs").update({ log, locked_at: null, ...patch } as Partial<AutomationRun>).eq("id", r.id).eq("company_id", r.company_id), "run.save");
  const note = (step: number, result: string) => log.push({ at: now().toISOString(), step, result });
  const end = (status: "DONE" | "FAILED" | "CANCELLED", patch: Partial<AutomationRun> = {}) => save({ status, finished_at: now().toISOString(), ...patch });

  const company = await must(deps.db.from("connect_companies").select("*").eq("id", r.company_id).single(), "company");
  const automation = await must(deps.db.from("connect_automations").select("active").eq("id", r.automation_id).single(), "automation");
  const version = await must(deps.db.from("connect_automation_versions").select("definition").eq("automation_id", r.automation_id).eq("version", r.version).single(), "version");
  const def = definitionSchema.parse(version.definition);
  if (!r.simulated && !automation.active) { note(r.path[0], "Automação desativada."); return end("CANCELLED"); }

  let index = r.path[0] ?? 0, done = r.steps_done;
  const reload = async () => (await deps.db.from("connect_contacts").select("*").eq("id", r.contact_id).eq("company_id", r.company_id).maybeSingle()).data;
  let contact = await reload();
  if (!contact) return end("CANCELLED");
  if (index === 0 && done === 0 && def.filter && !matches(contact, def.filter, now())) { note(0, "Contato não atende às condições."); return end("DONE"); }

  while (index < def.steps.length) {
    const step = def.steps[index];
    if (done++ > 100) { note(index, "Limite de passos."); return end("FAILED"); }
    if (step.type === "wait") {
      if (!r.simulated) { note(index, `Aguardando ${step.minutes} min.`); return save({ status: "WAITING", path: [index + 1], steps_done: done, next_run_at: new Date(now().getTime() + step.minutes * 60_000).toISOString() }); }
      note(index, `[simulação] aguardaria ${step.minutes} min.`);
    } else if (step.type === "condition") {
      if (!matches(contact, step.filter, now())) { note(index, "Condição não atendida: fim."); return end("DONE", { path: [index], steps_done: done }); }
      note(index, "Condição atendida.");
    } else if (step.type === "end") { note(index, "Encerrado."); break; }
    else if (r.simulated) {
      if (step.type === "send_template") {
        const t = (await deps.db.from("connect_templates").select("*").eq("id", step.templateId).eq("company_id", r.company_id).maybeSingle()).data;
        const p = t ? buildSendParameters(t, step.variables, contact) : null;
        note(index, p?.ok ? `[simulação] enviaria: ${p.preview}` : `[simulação] não enviaria: ${p ? p.reason : "template não encontrado"}`);
      } else note(index, `[simulação] ${STEP_TYPES[step.type]}.`);
    } else if (step.type === "send_template" || step.type === "send_text") {
      if (def.trigger.type === "due_date" && typeof r.context.due_at === "string") {
        const why = await stillDue(deps, contact, r.context.due_at);
        if (why) { note(index, `Não enviado: ${why}`); return end("DONE", { steps_done: done }); }
      }
      const base = { numberId: step.numberId, contact, origin: "AUTOMATION" as const, dedupeKey: `run:${r.id}:${index}` };
      let result;
      if (step.type === "send_text") {
        result = await enqueueMessage(deps, company, { ...base, category: "SERVICE", content: { type: "text", body: step.body } });
      } else {
        const t = (await deps.db.from("connect_templates").select("*").eq("id", step.templateId).eq("company_id", r.company_id).eq("status", "APPROVED").maybeSingle()).data;
        const p = t ? buildSendParameters(t, step.variables, contact) : null;
        result = t && p?.ok
          ? await enqueueMessage(deps, company, { ...base, category: t.category as Category, content: { type: "template", name: t.name, language: t.language, components: p.components, preview: p.preview } })
          : { ok: false as const, reason: p && !p.ok ? p.reason : "Template não aprovado." };
      }
      note(index, result.ok ? "Mensagem enfileirada." : `Não enviado: ${result.reason}`);
    } else if (step.type === "add_tag" || step.type === "remove_tag") {
      const tags = step.type === "add_tag" ? [...new Set([...contact.tags, step.tag])] : contact.tags.filter((t) => t !== step.tag);
      await run(deps.db.from("connect_contacts").update({ tags }).eq("id", contact.id).eq("company_id", r.company_id), "tag");
      note(index, `${STEP_TYPES[step.type]}: ${step.tag}`);
    } else if (step.type === "update_field") {
      // Alteração feita por automação não dispara novos gatilhos (evita ciclos).
      const patch = step.field === "relationship_status" ? { relationship_status: step.value } : { custom_fields: { ...contact.custom_fields, [step.field.slice(7)]: step.value } };
      await run(deps.db.from("connect_contacts").update(patch).eq("id", contact.id).eq("company_id", r.company_id), "field");
      note(index, "Campo atualizado.");
    } else if (step.type === "notify_team" || step.type === "handoff") {
      await run(deps.db.from("connect_conversations").update({ human_until: new Date(now().getTime() + 24 * 3600_000).toISOString(), status: "OPEN", unread: 1 }).eq("company_id", r.company_id).eq("contact_id", contact.id), "handoff");
      await deps.db.from("connect_audit_log").insert({ organization_id: r.organization_id, company_id: r.company_id, actor_label: "automação", action: step.type === "handoff" ? "conversation.handoff" : "team.notify", target: contact.id, meta: { message: step.type === "notify_team" ? step.message : null } });
      note(index, step.type === "handoff" ? "Encaminhado para atendimento humano." : `Equipe notificada: ${step.message}`);
    } else if (step.type === "webhook") {
      const ok = await queueDelivery(deps, company, step.endpointId, "automation.webhook", { automation_id: r.automation_id, contact_id: contact.id });
      note(index, ok ? "Webhook enfileirado." : "Endpoint não encontrado.");
    }
    contact = (await reload()) ?? contact;
    index++;
    // grava o avanço antes do próximo passo: uma queda não repete o que já foi feito
    if (!r.simulated) await save({ path: [index], steps_done: done, status: "RUNNING", locked_at: now().toISOString() });
  }
  return end("DONE", { path: [index], steps_done: done });
}

export async function processRuns(deps: Deps, deadline: number) {
  while (Date.now() < deadline) {
    const batch = await must(deps.db.rpc("connect_claim_runs", { p_limit: 20 }), "claim.runs");
    if (!batch.length) break;
    for (const r of batch) {
      try { await executeRun(deps, r); }
      catch (error) {
        console.error("[connect:run]", error instanceof Error ? error.message : "erro");
        await run(deps.db.from("connect_automation_runs").update((r.attempts >= 5 ? { status: "FAILED", finished_at: new Date().toISOString(), locked_at: null } : { status: "WAITING", next_run_at: new Date(Date.now() + r.attempts * 60_000).toISOString(), locked_at: null }) as Partial<AutomationRun>).eq("id", r.id), "run.fail");
      }
    }
  }
}

function localNow(at: Date, timeZone: string) {
  const s = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(at);
  const [date, time] = s.split(" ");
  return { date, time, weekday: new Date(`${date}T12:00:00Z`).getUTCDay() };
}
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Chave de dedupe do gatilho por data, ou null se o contato não se qualifica hoje. */
export function dateTriggerKey(t: Definition["trigger"], c: Contact, today: string): string | null {
  if (t.type === "birthday") return c.birth_date?.slice(5) === today.slice(5) ? `birthday:${c.id}:${today.slice(0, 4)}` : null;
  if (t.type === "join_date") return c.joined_at && !c.cancelled_at && addDays(c.joined_at, t.days) === today ? `join:${c.id}:${today}` : null;
  if (t.type === "due_date") return c.due_at && !c.cancelled_at && addDays(c.due_at, -t.days) === today ? `due:${c.id}:${c.due_at}` : null;
  if (t.type === "inactivity") return c.last_purchase_at && t.days > 0 && addDays(c.last_purchase_at.slice(0, 10), t.days) <= today ? `inactive:${c.id}:${c.last_purchase_at}` : null;
  if (t.type === "schedule") return `schedule:${c.id}:${today}`;
  return null;
}

/** Uma vez por dia local, a partir do horário configurado. */
export async function scheduleDateTriggers(deps: Deps) {
  const list = await must(deps.db.from("connect_automations").select("*").eq("active", true), "automations.date");
  for (const a of list) {
    const def = definitionSchema.safeParse(a.definition).data;
    if (!def || !["birthday", "join_date", "due_date", "inactivity", "schedule"].includes(def.trigger.type)) continue;
    const company = await must(deps.db.from("connect_companies").select("timezone").eq("id", a.company_id).single(), "company.tz");
    const local = localNow(deps.now?.() ?? new Date(), company.timezone);
    if (local.time < def.trigger.time || !def.trigger.weekdays.includes(local.weekday)) continue;
    if (a.last_scheduled_at && localNow(new Date(a.last_scheduled_at), company.timezone).date === local.date) continue;
    const contacts = await fetchAll<Contact>((from, to) => deps.db.from("connect_contacts").select("*").eq("company_id", a.company_id).order("id").range(from, to));
    for (const c of contacts) {
      const key = dateTriggerKey(def.trigger, c, local.date);
      if (key) await createRun(deps, a, c.id, key, c.due_at ? { due_at: c.due_at } : {}, 0);
    }
    await run(deps.db.from("connect_automations").update({ last_scheduled_at: (deps.now?.() ?? new Date()).toISOString() }).eq("id", a.id), "automation.scheduled");
  }
}
