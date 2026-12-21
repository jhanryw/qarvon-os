"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { cancelAppointmentOnGoogle } from "@/lib/scheduling/google-sync";
import type { Appointment } from "@/lib/scheduling/types";
import type { DeletionEntity, DeletionPreview, DeletionResult } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs fora de types/database.ts
const db = async () => (await createClient()) as any;

const MESSAGES: Record<string, string> = {
  QARVON_FORBIDDEN: "Apenas administradores podem excluir registros.",
  QARVON_NOT_FOUND: "Registro não encontrado (talvez já tenha sido excluído).",
  QARVON_BLOCKED: "Este registro não pode ser excluído por esta operação (veja a explicação na confirmação).",
  QARVON_INVALID_INPUT: "Operação de exclusão inválida.",
};

function translate(error: { message?: string }): string {
  const code = Object.keys(MESSAGES).find((c) => error.message?.includes(c));
  return code ? MESSAGES[code] : "Não foi possível concluir a exclusão. Nada foi alterado; tente novamente.";
}

export async function previewDeletionAction(entity: DeletionEntity, id: string): Promise<{ status: "success"; preview: DeletionPreview } | { status: "error"; message: string }> {
  try {
    await requirePermission("clients.classify"); // ADMIN
    const { data, error } = await (await db()).rpc("deletion_preview", { p_entity: entity, p_id: id });
    if (error) return { status: "error", message: translate(error) };
    return { status: "success", preview: data as DeletionPreview };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("previewDeletionAction", error);
    return { status: "error", message: "Não foi possível calcular o impacto da exclusão." };
  }
}

/**
 * Executa a exclusão. A RPC revalida o impacto (fingerprint) na hora: se mudou desde a prévia, devolve a nova prévia
 * para nova confirmação. Eventos externos (Google Calendar) são cancelados ANTES; se falharem, nada é excluído, a falha
 * é registrada e o administrador pode tentar de novo (ou excluir mesmo assim, ciente de que o evento externo permanece).
 */
export async function executeDeletionAction(input: {
  entity: DeletionEntity;
  id: string;
  fingerprint: string;
  reason?: string;
  acceptExternalFailure?: boolean;
}): Promise<DeletionResult> {
  try {
    await requirePermission("clients.classify");
    const supabase = await db();

    const { data: current, error: pvError } = await supabase.rpc("deletion_preview", { p_entity: input.entity, p_id: input.id });
    if (pvError) return { status: "error", message: translate(pvError) };
    const preview = current as DeletionPreview;
    if (preview.fingerprint !== input.fingerprint) return { status: "changed", preview, message: "Os registros vinculados mudaram desde a prévia. Revise e confirme novamente." };

    for (const ext of preview.external ?? []) {
      if (ext.kind !== "google_calendar") continue;
      const outcome = await cancelAppointmentOnGoogle({ id: input.id, owner_profile_id: ext.owner_profile_id, google_event_id: ext.event_id } as unknown as Appointment);
      if (outcome.status !== "SYNCED" && outcome.status !== "NOT_APPLICABLE" && !input.acceptExternalFailure) {
        await supabase.rpc("deletion_record_failure", { p_entity: input.entity, p_id: input.id, p_detail: `google_calendar:${outcome.status}` });
        return {
          status: "external_failed",
          message: "Não foi possível cancelar o evento no Google Calendar (integração indisponível ou sem conexão). Nada foi excluído e a falha foi registrada. Tente novamente ou exclua mesmo assim — o evento externo permanecerá no Google.",
        };
      }
    }

    const { data, error } = await supabase.rpc("deletion_execute", {
      p_entity: input.entity, p_id: input.id, p_fingerprint: input.fingerprint, p_reason: input.reason ?? null,
    });
    if (error) {
      if (error.message?.includes("QARVON_PREVIEW_CHANGED")) {
        const fresh = await supabase.rpc("deletion_preview", { p_entity: input.entity, p_id: input.id });
        return { status: "changed", preview: fresh.data as DeletionPreview, message: "Os registros vinculados mudaram desde a prévia. Revise e confirme novamente." };
      }
      console.error("executeDeletionAction: falha (revertida)", { entity: input.entity, code: error.code });
      return { status: "error", message: translate(error) };
    }
    revalidatePath("/", "layout"); // listagens, contadores, dashboard e cockpit
    return { status: "success", mode: (data as { mode?: "DELETE" | "CANCEL" })?.mode ?? "DELETE" };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("executeDeletionAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível concluir a exclusão. Nada foi alterado; tente novamente." };
  }
}
