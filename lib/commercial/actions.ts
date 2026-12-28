"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { dealSchema, diagnosisSchema } from "@/lib/commercial/schemas";
import { computeDeal, ISSUE_LABELS, PRICING_VERSION } from "@/lib/commercial/pricing";
import type { Json } from "@/types/database";

export interface SaveResult { status: "success" | "error"; message: string }

async function save(leadId: string, kind: "DIAGNOSIS" | "DEAL", data: Json): Promise<SaveResult> {
  const db = await createClient();
  const { data: row, error } = await db.rpc("save_commercial_record", {
    p_lead_id: z.string().uuid().parse(leadId), p_kind: kind, p_data: data, p_engine_version: PRICING_VERSION,
  });
  if (error || !row) {
    console.error("save_commercial_record", { code: error?.code });
    return { status: "error", message: "Não foi possível salvar. Confirme se a migration 20270117100000 foi aplicada." };
  }
  revalidatePath(`/crm/${leadId}/comercial`);
  return { status: "success", message: `Versão ${row.version} salva.` };
}

function fail(error: unknown): SaveResult {
  if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
  if (error instanceof AppError && error.code === "FORBIDDEN") return { status: "error", message: error.message };
  console.error("commercial: erro inesperado");
  return { status: "error", message: "Não foi possível salvar." };
}

export async function saveDiagnosisAction(leadId: string, input: unknown): Promise<SaveResult> {
  try {
    await requirePermission("crm");
    return await save(leadId, "DIAGNOSIS", diagnosisSchema.parse(input) as Json);
  } catch (error) { return fail(error); }
}

export async function saveDealAction(leadId: string, input: unknown): Promise<SaveResult> {
  try {
    await requirePermission("commercial.deals");
    const deal = dealSchema.parse(input);
    const { blocking } = computeDeal(deal);
    if (blocking.length) return { status: "error", message: blocking.map((i) => ISSUE_LABELS[i]).join(" ") };
    return await save(leadId, "DEAL", deal as Json);
  } catch (error) { return fail(error); }
}
