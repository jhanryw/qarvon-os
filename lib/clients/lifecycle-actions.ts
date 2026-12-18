"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { listEntries } from "@/lib/finance/entries";
import { cancelReceivable } from "@/lib/finance/mutations";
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

// Opcional ao encerrar o relacionamento: cancela (não apaga) cobranças em aberto SEM nenhum pagamento
// e com vencimento depois da data de encerramento. Cobranças já recebidas ou parcialmente pagas ficam
// intactas (devolução = estorno em Lançamentos). Retorna a quantidade cancelada.
export async function cancelFutureReceivablesAction(input: unknown) {
  return run(async () => {
    const { clientId, after } = z.object({ clientId: z.string().uuid(), after: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(input);
    await requirePermission("finance");
    const entries = await listEntries({ type: "REVENUE", clientId });
    const targets = entries.filter((e) => e.paid === 0 && e.status !== "CANCELLED" && e.status !== "PAID" && e.dueDate > after);
    for (const entry of targets) await cancelReceivable({ receivableId: entry.id });
    return { message: `${targets.length} cobrança(s) futura(s) cancelada(s).` };
  });
}
