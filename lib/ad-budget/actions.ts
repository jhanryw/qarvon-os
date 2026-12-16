"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runBudgetForOrganization } from "@/lib/ad-budget/job";
import type { Db } from "@/lib/performance/load";
import type { FormState } from "@/lib/performance/actions";
import { parseAmount, zonedToUtc } from "@/lib/ad-budget/input";

const entrySchema = z.object({
  ad_account_id: z.uuid(),
  kind: z.enum(["BALANCE", "RECHARGE", "ADJUSTMENT"]),
  amount: z.preprocess(parseAmount, z.number({ error: "Informe um valor válido." }).finite().min(-999999999).max(999999999)),
  occurred_at: z.string().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/).optional(),
  note: z.string().trim().max(500).optional(),
});
const settingsSchema = z.object({
  ad_account_id: z.uuid(),
  payment_mode: z.preprocess((v) => v || null, z.enum(["PREPAID", "POSTPAID"]).nullable()),
  window_days: z.coerce.number().int().min(1).max(30),
  surcharge_pct: z.preprocess((v) => parseAmount(v) ?? 0, z.number().min(0).max(50)),
  reminder_hours: z.preprocess((v) => (v ? Number(v) : null), z.number().int().min(1).max(168).nullable()),
});

async function run(work: () => Promise<void>, done: string): Promise<FormState> {
  try {
    await work();
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    console.error("verba:", e);
    return { ok: false, message: "Não foi possível salvar. Verifique os valores." };
  }
  revalidatePath("/clientes", "layout");
  revalidatePath("/trafego-pago", "layout");
  return { ok: true, message: done };
}

// Reavalia na hora para o alerta não esperar o próximo job. Falha aqui não desfaz o registro.
async function reevaluate(organizationId: string) {
  try {
    await runBudgetForOrganization(createAdminClient() as Db, organizationId, new Date());
  } catch (e) {
    console.error("verba: falha ao reavaliar", e);
  }
}

async function accountTimezone(db: Db, organizationId: string, id: string): Promise<string> {
  const { data, error } = await db.from("ad_accounts").select("timezone").eq("organization_id", organizationId).eq("id", id).maybeSingle();
  if (error || !data) throw new Error("Conta não encontrada.");
  return data.timezone;
}

export async function addBudgetEntryAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    const v = entrySchema.parse(Object.fromEntries(form));
    const db = (await createClient()) as Db;
    const timezone = await accountTimezone(db, organizationId, v.ad_account_id);
    const { error } = await db.from("ad_budget_entries").insert({
      organization_id: organizationId, ad_account_id: v.ad_account_id, kind: v.kind, amount: v.amount, note: v.note || null,
      ...(v.occurred_at ? { occurred_at: zonedToUtc(v.occurred_at, timezone).toISOString() } : {}),
    });
    if (error) throw error;
    await reevaluate(organizationId);
  }, "Registrado.");
}

export async function saveBudgetSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requirePermission("traffic.write");
    const { organizationId } = await getTenantContext();
    const v = settingsSchema.parse(Object.fromEntries(form));
    const db = (await createClient()) as Db;
    await accountTimezone(db, organizationId, v.ad_account_id);
    const { error } = await db.from("ad_budget_settings").upsert({
      ...v, organization_id: organizationId, control_enabled: form.get("control_enabled") === "on",
      off_weekdays: form.getAll("off_weekdays").map(Number).filter((n) => n >= 0 && n <= 6), updated_at: new Date().toISOString(),
    }, { onConflict: "ad_account_id" });
    if (error) throw error;
    await reevaluate(organizationId);
  }, "Configuração salva.");
}
