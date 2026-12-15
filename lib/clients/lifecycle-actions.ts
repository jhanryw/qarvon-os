"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { deleteClientPermanently, getClientDeletionImpact, setClientLifecycle, type DeletionImpact } from "@/lib/clients/lifecycle";

export interface LifecycleResult {
  status: "success" | "error";
  message?: string;
  impact?: DeletionImpact[];
}

async function run(work: () => Promise<Partial<LifecycleResult> | void>): Promise<LifecycleResult> {
  try {
    await requirePermission("clients.classify"); // ADMIN
    const extra = await work();
    revalidatePath("/clientes");
    revalidatePath("/clientes/[id]", "page");
    return { ...(extra ?? {}), status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message };
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("ciclo de vida do cliente: erro inesperado", error);
    return { status: "error", message: "Não foi possível concluir a operação." };
  }
}

export async function setClientLifecycleAction(input: unknown) {
  return run(() => setClientLifecycle(input));
}
export async function getClientImpactAction(clientId: unknown) {
  return run(async () => ({ impact: await getClientDeletionImpact(z.string().uuid().parse(clientId)) }));
}
export async function deleteClientPermanentlyAction(input: unknown) {
  return run(() => deleteClientPermanently(input));
}
