"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { getAcquisition } from "@/lib/public-forms/analytics-queries";
import { candidatesFromRow, type Candidate } from "@/lib/growth/os-import";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs novas fora de types/database.ts
const db = async () => (await createClient()) as any;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const input = z.object({ formId: z.string().uuid(), from: z.string().regex(DATE), to: z.string().regex(DATE) }).refine((v) => v.from <= v.to && Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000, "Período inválido (máximo 366 dias).");

export interface Preview { status: "success" | "error"; message?: string; candidates?: Candidate[]; campaignClass?: string | null }

async function load(raw: z.input<typeof input>) {
  await requirePermission("growth.benchmarks");
  const v = input.parse(raw);
  const client = await db();
  const { data: form } = await client.from("public_forms").select("id, campaign_class").eq("id", v.formId).maybeSingle();
  if (!form) throw new Error("not_found");
  const { data: cur } = await client.rpc("growth_period_currencies", { p_from: v.from, p_to: v.to });
  const [row] = await getAcquisition({ from: v.from, to: v.to, form: v.formId }, "total");
  return { v, form: form as { id: string; campaign_class: string | null }, candidates: candidatesFromRow(row ?? null, (cur ?? []) as string[]) };
}

export async function previewOsBenchmarksAction(raw: z.input<typeof input>): Promise<Preview> {
  try {
    const { form, candidates } = await load(raw);
    return { status: "success", candidates, campaignClass: form.campaign_class };
  } catch (e) {
    return { status: "error", message: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Dados inválidos.") : "Não foi possível calcular as referências." };
  }
}

// Recalcula no servidor e só importa o que está disponível E foi selecionado pelo administrador.
export async function importOsBenchmarksAction(raw: z.input<typeof input> & { metrics: string[] }): Promise<{ status: "success" | "error"; message?: string; imported?: number; skipped?: number }> {
  try {
    const { v, form, candidates } = await load(raw);
    if (!form.campaign_class) return { status: "error", message: "Classifique o formulário (B2B Qarvon ou demanda de cliente) antes de importar." };
    const picked = candidates.filter((c) => c.available && raw.metrics.includes(c.metric));
    let imported = 0, skipped = 0;
    for (const c of picked) {
      const { data, error } = await (await db()).rpc("import_growth_benchmark", {
        p_form_id: v.formId,
        p: { metric: c.metric, value: c.value, period_start: v.from, period_end: v.to, metric_definition: c.definition, sample_size: c.sampleSize, confidence: c.confidence, currency: "BRL",
          lead_definition: "Contato identificado (WhatsApp válido) em sessão de formulário", import_ref: { counts: c.counts, source: "forms_acquisition" } },
      });
      if (error) return { status: "error", message: "Não foi possível importar.", imported };
      if (data) imported++; else skipped++;
    }
    revalidatePath("/growth/benchmarks");
    return { status: "success", imported, skipped };
  } catch (e) {
    return { status: "error", message: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Dados inválidos.") : "Não foi possível importar." };
  }
}

export async function setFormCampaignClassAction(formId: string, campaignClass: "B2B_ACQUISITION" | "CLIENT_DEMAND" | null) {
  try {
    await requirePermission("growth.benchmarks");
    const { error } = await (await db()).rpc("set_form_campaign_class", { p_form_id: z.string().uuid().parse(formId), p_class: campaignClass });
    revalidatePath("/growth/benchmarks");
    return error ? { status: "error" as const, message: "Não foi possível classificar." } : { status: "success" as const };
  } catch {
    return { status: "error" as const, message: "Não foi possível classificar." };
  }
}
