"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { recordReconciliation, type Reconciliation } from "@/lib/finance/reconciliation";

export async function recordReconciliationAction(input: unknown): Promise<{ status: "success" | "error"; message?: string; result?: Reconciliation }> {
  try {
    await requirePermission("finance");
    const result = await recordReconciliation(input);
    revalidatePath("/financeiro/caixa");
    return { status: "success", result };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message };
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("conferência de caixa: erro inesperado", error);
    return { status: "error", message: "Não foi possível registrar a conferência." };
  }
}
