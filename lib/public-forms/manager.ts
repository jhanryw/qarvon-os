"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formConfigSchema } from "@/lib/public-forms/config-schema";
import { qualificationCriteria, capiPixelError, validateForPublish } from "@/lib/public-forms/publish-validation";
import { validateFormSlug } from "@/lib/public-forms/slug";
import { blankForm } from "@/lib/public-forms/template";
import { importStaticForms } from "@/lib/public-forms/import";
import type { RpcClient } from "@/lib/public-forms/repository";

export interface ActionResult { status: "success" | "error"; message?: string; id?: string; errors?: string[]; criteria?: string[] }

const MESSAGES: Record<string, string> = {
  QARVON_SLUG_TAKEN: "Este slug já está em uso.",
  QARVON_SLUG_LOCKED: "O slug não pode mudar depois da primeira publicação.",
  QARVON_ARCHIVED: "Formulário arquivado: restaure antes de editar.",
  QARVON_NO_DRAFT: "Não há rascunho para publicar.",
  QARVON_DRAFT_CHANGED: "O rascunho mudou durante a validação. Tente publicar novamente.",
  QARVON_NOT_FOUND: "Registro não encontrado.",
  QARVON_FORBIDDEN: "Você não tem permissão para esta operação.",
  QARVON_ALREADY_LINKED: "Este contato já está vinculado ao CRM.",
  QARVON_NOT_IDENTIFIED: "Contato sem WhatsApp: não pode ser encaminhado.",
  QARVON_INVALID_INPUT: "Dados inválidos.",
};
function fail(error: { message: string } | null | undefined): ActionResult {
  const code = Object.keys(MESSAGES).find((c) => error?.message?.includes(c));
  return { status: "error", message: code ? MESSAGES[code] : "Não foi possível concluir a operação." };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs novas fora de types/database.ts
const db = async () => (await createClient()) as any;
const slugSchema = z.string().superRefine((v, ctx) => { const m = validateFormSlug(v); if (m) ctx.addIssue({ code: "custom", message: m }); });
const uuid = z.string().uuid();
const name = z.string().trim().min(1, "Informe o nome.").max(100);

async function run(permission: "forms.manage" | "forms.responses", work: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    await requirePermission(permission);
    const r = await work();
    revalidatePath("/forms");
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: e.issues[0]?.message };
    console.error("forms: erro inesperado");
    return { status: "error", message: "Não foi possível concluir a operação." };
  }
}

export async function createFormAction(input: { slug: string; name: string }) {
  return run("forms.manage", async () => {
    const slug = slugSchema.parse(input.slug), n = name.parse(input.name);
    const { data, error } = await (await db()).rpc("create_public_form", { p_slug: slug, p_name: n, p_config: blankForm(slug, n) });
    return error ? fail(error) : { status: "success", id: data as string };
  });
}

export async function saveDraftAction(formId: string, input: { config: unknown; name: string; slug: string; defaultSource: string | null }) {
  return run("forms.manage", async () => {
    const parsed = formConfigSchema.safeParse(input.config);
    if (!parsed.success) return { status: "error", message: "Configuração inválida.", errors: parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`) };
    const { error } = await (await db()).rpc("save_form_draft", {
      p_form_id: uuid.parse(formId), p_config: parsed.data, p_name: name.parse(input.name), p_slug: slugSchema.parse(input.slug),
      p_default_source: input.defaultSource ? uuid.parse(input.defaultSource) : null,
    });
    revalidatePath(`/forms/${formId}`);
    return error ? fail(error) : { status: "success" };
  });
}

export async function publishFormAction(formId: string) {
  return run("forms.manage", async () => {
    const client = await db();
    const { data, error } = await client.rpc("get_form_for_edit", { p_form_id: uuid.parse(formId) });
    if (error || !data) return fail(error ?? { message: "QARVON_NOT_FOUND" });
    if (!data.has_draft) return fail({ message: "QARVON_NO_DRAFT" });
    const v = validateForPublish(data.config);
    if (!v.ok) return { status: "error", message: "A configuração não pode ser publicada.", errors: v.errors };
    if (v.config.scheduling?.mode === "native") {
      const { data: bt, error: btError } = await client.from("booking_types").select("slug, active").eq("slug", v.config.scheduling.bookingType ?? "").maybeSingle();
      if (btError) return { status: "error", message: "A configuração não pode ser publicada.", errors: ["Não foi possível consultar o tipo de agendamento. Tente publicar novamente."] };
      if (!bt) return { status: "error", message: "A configuração não pode ser publicada.", errors: ["O tipo de agendamento selecionado não existe. Crie-o em Agenda → Tipos."] };
      if (!bt.active) return { status: "error", message: "A configuração não pode ser publicada.", errors: ["O tipo de agendamento selecionado está inativo. Ative-o em Agenda → Tipos."] };
    }
    const tr = v.config.tracking;
    if (tr?.metaPixelId && Object.values(tr.capiEvents ?? {}).some(Boolean)) {
      const { data: mi, error: miError } = await client.rpc("get_meta_integration_settings");
      if (miError) console.error(`forms: consulta da integração Meta falhou code=${miError.code}`);
      const blocked = capiPixelError(tr.metaPixelId, miError ? null : (mi?.[0] ?? null));
      if (blocked) return { status: "error", message: "A configuração não pode ser publicada.", errors: [blocked] };
    }
    const { error: e2 } = await client.rpc("publish_form_draft", { p_form_id: formId, p_expected_hash: data.content_hash });
    revalidatePath(`/forms/${formId}`);
    return e2 ? fail(e2) : { status: "success", criteria: qualificationCriteria(v.config) };
  });
}

export async function setFormStateAction(formId: string, action: "UNPUBLISH" | "REPUBLISH" | "ARCHIVE" | "RESTORE") {
  return run("forms.manage", async () => {
    const { error } = await (await db()).rpc("set_form_state", { p_form_id: uuid.parse(formId), p_action: z.enum(["UNPUBLISH", "REPUBLISH", "ARCHIVE", "RESTORE"]).parse(action) });
    return error ? fail(error) : { status: "success" };
  });
}

export async function restoreVersionAction(formId: string, versionId: string) {
  return run("forms.manage", async () => {
    const { error } = await (await db()).rpc("restore_form_version", { p_form_id: uuid.parse(formId), p_version_id: uuid.parse(versionId) });
    revalidatePath(`/forms/${formId}`);
    return error ? fail(error) : { status: "success" };
  });
}

export async function duplicateFormAction(formId: string, input: { slug: string; name: string }) {
  return run("forms.manage", async () => {
    const { data, error } = await (await db()).rpc("duplicate_public_form", { p_form_id: uuid.parse(formId), p_slug: slugSchema.parse(input.slug), p_name: name.parse(input.name) });
    return error ? fail(error) : { status: "success", id: data as string };
  });
}

export async function forwardToCrmAction(sessionId: string) {
  return run("forms.responses", async () => {
    const { error } = await (await db()).rpc("forward_session_to_crm", { p_session_id: uuid.parse(sessionId) });
    revalidatePath("/forms/respostas");
    return error ? fail(error) : { status: "success" };
  });
}

export async function importFormsAction(): Promise<ActionResult & { results?: Array<{ slug: string; result: string }> }> {
  try {
    const { profile } = await requirePermission("forms.manage");
    const results = await importStaticForms(createAdminClient() as unknown as RpcClient, profile.organization_id);
    revalidatePath("/forms");
    return { status: "success", results };
  } catch {
    return { status: "error", message: "Não foi possível importar os formulários." };
  }
}

export async function setFormDimensionsAction(formId: string, input: { macro: string; sub: string; specialtyQuestionId: string }) {
  return run("forms.manage", async () => {
    const { error } = await (await db()).rpc("set_form_dimensions", { p_form_id: uuid.parse(formId), p_macro: input.macro.slice(0, 80), p_sub: input.sub.slice(0, 80), p_specialty_question_id: input.specialtyQuestionId.slice(0, 60) });
    revalidatePath(`/forms/${formId}`);
    return error ? fail(error) : { status: "success" };
  });
}

export async function setContactBlockAction(leadId: string, blocked: boolean, reason: string) {
  return run("forms.responses", async () => {
    const { error } = await (await db()).rpc("set_lead_contact_block", { p_lead_id: uuid.parse(leadId), p_blocked: blocked, p_reason: reason.slice(0, 300) });
    return error ? fail(error) : { status: "success" };
  });
}

export async function setAttendanceAction(appointmentId: string, attendance: "ATTENDED" | "NO_SHOW" | "PENDING") {
  return run("forms.responses", async () => {
    const { error } = await (await db()).rpc("set_appointment_attendance", { p_appointment_id: uuid.parse(appointmentId), p_attendance: z.enum(["ATTENDED", "NO_SHOW", "PENDING"]).parse(attendance) });
    return error ? { status: "error", message: "Não foi possível registrar (só reuniões confirmadas que já começaram)." } : { status: "success" };
  });
}
