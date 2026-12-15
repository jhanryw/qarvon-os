// A2 — ciclo de vida do cliente. Regras (só ADMIN, motivo, trilha, bloqueio por
// dependências) ficam nas RPCs do banco; aqui só validação e tradução de erros.
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs fora de types/database.ts
const db = async () => (await createClient()) as any;

const reason = z.string().trim().min(3, "Informe o motivo (mínimo 3 caracteres).").max(500);
export const lifecycleSchema = z.object({
  clientId: z.string().uuid(),
  action: z.enum(["CLOSE", "REOPEN", "ARCHIVE", "RESTORE"]),
  reason,
  endedAt: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
});
export const deleteClientSchema = z.object({ clientId: z.string().uuid(), reason });

const MESSAGES: Record<string, string> = {
  QARVON_FORBIDDEN: "Apenas administradores podem executar esta ação.",
  QARVON_NOT_FOUND: "Cliente não encontrado.",
  QARVON_CLIENT_ACTIVE: "Cliente ativo não é arquivado: encerre o relacionamento ou pause antes.",
  QARVON_HAS_DEPENDENCIES: "O cliente tem registros que precisam ser preservados (contratos, financeiro, etc.). Encerre e arquive em vez de excluir.",
  QARVON_INVALID_INPUT: "Ação não permitida para o estado atual do cliente.",
};

function fail(fallback: string, error: { message: string }): never {
  const code = Object.keys(MESSAGES).find((c) => error.message?.includes(c));
  if (code) throw new AppError("VALIDATION_ERROR", MESSAGES[code]);
  throw new AppError("DATABASE_ERROR", fallback, error);
}

export async function setClientLifecycle(input: unknown): Promise<void> {
  const v = lifecycleSchema.parse(input);
  const { error } = await (await db()).rpc("set_client_lifecycle", {
    p_client_id: v.clientId, p_action: v.action, p_reason: v.reason, p_date: v.endedAt ?? null,
  });
  if (error) fail("Falha ao atualizar o cliente.", error);
}

export interface DeletionImpact {
  reason: string;
  count: number;
  blocks: boolean;
}

export async function getClientDeletionImpact(clientId: string): Promise<DeletionImpact[]> {
  const id = z.string().uuid().parse(clientId);
  const { data, error } = await (await db()).rpc("client_deletion_impact", { p_client_id: id });
  if (error) fail("Falha ao verificar as dependências.", error);
  return (data ?? []).map((r: { reason: string; row_count: number; blocks: boolean }) => ({
    reason: r.reason, count: Number(r.row_count), blocks: r.blocks,
  }));
}

export async function deleteClientPermanently(input: unknown): Promise<void> {
  const v = deleteClientSchema.parse(input);
  const { error } = await (await db()).rpc("delete_client_permanently", { p_client_id: v.clientId, p_reason: v.reason });
  if (error) fail("Falha ao excluir o cliente.", error);
}
