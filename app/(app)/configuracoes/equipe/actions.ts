"use server";

import { z } from "zod";
import { AppError, type AppErrorCode } from "@/lib/errors";
import { inviteTeamMember, updateTeamMember, type InviteTeamMemberResult, type TeamMember } from "@/lib/team/mutations";

interface ActionResult<T = undefined> {
  success: boolean;
  message?: string;
  data?: T;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "NO_ACCESS":
      return "Só administradores podem gerenciar a equipe.";
    case "NOT_FOUND":
      return "Usuário não encontrado nesta organização.";
    case "LAST_ADMIN_PROTECTED":
      return "Esta organização precisa de ao menos um administrador ativo — escolha outro ADMIN antes de alterar este usuário.";
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    default:
      return "Não foi possível completar a operação. Tente novamente.";
  }
}

function mapError<T>(error: unknown, logLabel: string): ActionResult<T> {
  if (error instanceof z.ZodError) {
    return { success: false, message: error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (error instanceof AppError) {
    return { success: false, message: friendlyMessage(error.code) };
  }
  console.error(`${logLabel}: erro inesperado`, error);
  return { success: false, message: "Não foi possível completar a operação. Tente novamente." };
}

export async function inviteTeamMemberAction(input: unknown): Promise<ActionResult<InviteTeamMemberResult>> {
  try {
    const data = await inviteTeamMember(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "inviteTeamMemberAction");
  }
}

export async function updateTeamMemberAction(input: unknown): Promise<ActionResult<TeamMember>> {
  try {
    const data = await updateTeamMember(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "updateTeamMemberAction");
  }
}
