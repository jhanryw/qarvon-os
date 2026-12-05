"use server";

import { z } from "zod";
import { AppError, type AppErrorCode } from "@/lib/errors";
import { updateOrganizationSettings, type Organization } from "@/lib/organizations/mutations";

interface ActionResult<T = undefined> {
  success: boolean;
  message?: string;
  data?: T;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "NO_ACCESS":
      return "Só administradores podem editar as configurações da organização.";
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    default:
      return "Não foi possível salvar as configurações da organização. Tente novamente.";
  }
}

export async function updateOrganizationSettingsAction(
  input: unknown,
): Promise<ActionResult<Organization>> {
  try {
    const data = await updateOrganizationSettings(input);
    return { success: true, data };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { success: false, message: friendlyMessage(error.code) };
    }
    console.error("updateOrganizationSettingsAction: erro inesperado", error);
    return { success: false, message: "Não foi possível salvar as configurações da organização. Tente novamente." };
  }
}
