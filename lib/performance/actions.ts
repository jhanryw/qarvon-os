"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { addDays } from "@/lib/meta-marketing/dates";
import { evaluate } from "@/lib/performance/engine";
import { loadInput, loadSettings, type Db } from "@/lib/performance/load";
import { latestRevision, saveReport } from "@/lib/performance/report";

export interface FormState { ok?: boolean; message?: string }
const db = async () => (await createClient()) as Db;

// vazio = não informado; aceita vírgula decimal
const optionalNumber = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(/\./g, (m, i, s) => (s.includes(",") ? "" : m)).replace(",", "."))), z.number().finite().positive().nullable());
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuid = z.preprocess((v) => v || null, z.uuid().nullable());

const profileSchema = z.object({
  id: uuid, client_id: z.uuid(), ad_account_id: uuid, label: z.string().trim().min(1, "Informe o nome do modelo.").max(120),
  result_kind: z.enum(["CONVERSATIONS", "LEADS", "PURCHASES"]), niche_id: uuid, sub_niches: z.string().max(500).optional(),
  business_model: text(80), objective: text(120), region: text(120), benchmark_id: uuid,
  goal_cost: optionalNumber, goal_roas: optionalNumber, goal_source: z.preprocess((v) => v || null, z.enum(["CONTRACT", "CUSTOM"]).nullable()),
  tolerance_pct: optionalNumber, critical_pct: optionalNumber, min_results: optionalNumber,
});
const settingsSchema = z.object({
  tolerance_pct: optionalNumber, critical_pct: optionalNumber, min_conversations: optionalNumber, min_leads: optionalNumber, min_purchases: optionalNumber,
  no_result_spend: optionalNumber, max_data_age_hours: optionalNumber, min_accounts_own_benchmark: optionalNumber, report_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
});

async function run(work: () => Promise<{ error: unknown } | void>, done: string): Promise<FormState> {
  try {
    const result = await work();
    if (result?.error) {
      console.error("performance: falha ao gravar", result.error);
      const e = result.error as { code?: string; message?: string };
      // regra do banco: crítico > tolerância (também no modelo da conta) — diz qual campo e o que é esperado
      if (e.code === "23514" && /bands/.test(e.message ?? "")) return { ok: false, message: "Crítico acima de (%) precisa ser maior que a Tolerância (%). Ajuste os dois valores." };
      return { ok: false, message: "Não foi possível salvar. Verifique os valores." };
    }
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    console.error("performance:", e);
    return { ok: false, message: "Não foi possível concluir a operação." };
  }
  revalidatePath("/trafego-pago", "layout");
  revalidatePath("/clientes", "layout");
  return { ok: true, message: done };
}

export async function saveProfileAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    const { id, sub_niches, ...p } = profileSchema.parse(Object.fromEntries(form));
    const row = { ...p, sub_niches: (sub_niches ?? "").split(",").map((s) => s.trim()).filter(Boolean), updated_at: new Date().toISOString(), active: true };
    const supabase = await db();
    return id
      ? supabase.from("performance_profiles").update(row).eq("id", id).eq("organization_id", organizationId)
      : supabase.from("performance_profiles").insert({ ...row, organization_id: organizationId });
  }, "Modelo salvo.");
}

export async function deactivateProfileAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    return (await db()).from("performance_profiles").update({ active: false }).eq("id", z.uuid().parse(form.get("id"))).eq("organization_id", organizationId);
  }, "Modelo desativado.");
}

export async function linkCampaignAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    const campaignId = z.uuid().parse(form.get("campaign_id"));
    const profileId = uuid.parse(form.get("profile_id"));
    const supabase = await db();
    return profileId
      ? supabase.from("performance_campaign_links").upsert({ organization_id: organizationId, campaign_id: campaignId, profile_id: profileId }, { onConflict: "organization_id,campaign_id" })
      : supabase.from("performance_campaign_links").delete().eq("organization_id", organizationId).eq("campaign_id", campaignId);
  }, "Vínculo atualizado.");
}

export async function saveSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("performance.manage");
    const { organizationId } = await getTenantContext();
    const s = settingsSchema.parse(Object.fromEntries(form));
    const filled = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null));
    return (await db()).from("performance_settings").upsert({ ...filled, organization_id: organizationId, updated_at: new Date().toISOString() });
  }, "Parâmetros salvos.");
}

export async function reevaluateAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("performance.manage");
    const { organizationId } = await getTenantContext();
    const date = z.iso.date().parse(form.get("date"));
    const supabase = await db();
    const now = new Date(`${addDays(date, 1)}T15:00:00Z`);
    const settings = await loadSettings(supabase, organizationId);
    const evaluation = evaluate(await loadInput(supabase, organizationId, now), settings, now);
    const latest = await latestRevision(supabase, organizationId, date);
    await saveReport(supabase, organizationId, date, evaluation, (latest?.revision ?? 0) + 1, true);
  }, "Reavaliação gravada como nova revisão.");
}
