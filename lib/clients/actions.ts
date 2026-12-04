"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createClient as createClientRecord,
  updateClient,
  createClientService,
} from "@/lib/clients/mutations";
import {
  parseCreateClientFormData,
  parseCreateClientServiceFormData,
} from "@/lib/clients/form";
import { AppError, type AppErrorCode } from "@/lib/errors";

export interface ClientFormActionState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    case "NOT_FOUND":
      return "Cliente não encontrado.";
    case "DATABASE_ERROR":
    default:
      return "Não foi possível salvar. Tente novamente.";
  }
}

// Mesmo padrão de mapActionError em lib/leads/actions.ts: nunca serializa
// cause/SQL/stack para o browser; sessão/acesso viram redirect.
function mapActionError(
  error: unknown,
  logLabel: string,
): ClientFormActionState {
  if (error instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      status: "error",
      message: "Verifique os campos destacados.",
      fieldErrors,
    };
  }

  if (error instanceof AppError) {
    if (error.code === "UNAUTHENTICATED") redirect("/login");
    if (error.code === "NO_ACCESS") redirect("/sem-acesso");
    return { status: "error", message: friendlyMessage(error.code) };
  }

  console.error(`${logLabel}: erro inesperado`, error);
  return {
    status: "error",
    message: "Não foi possível salvar. Tente novamente.",
  };
}

export async function createClientAction(
  _prevState: ClientFormActionState,
  formData: FormData,
): Promise<ClientFormActionState> {
  try {
    const input = parseCreateClientFormData(formData);
    await createClientRecord(input);
    return { status: "success" };
  } catch (error) {
    return mapActionError(error, "createClientAction");
  }
}

export async function updateClientAction(
  clientId: string,
  _prevState: ClientFormActionState,
  formData: FormData,
): Promise<ClientFormActionState> {
  try {
    const input = parseCreateClientFormData(formData);
    await updateClient(clientId, input);
    return { status: "success" };
  } catch (error) {
    return mapActionError(error, "updateClientAction");
  }
}

export async function createClientServiceAction(
  clientId: string,
  _prevState: ClientFormActionState,
  formData: FormData,
): Promise<ClientFormActionState> {
  try {
    const input = parseCreateClientServiceFormData(formData);
    await createClientService(clientId, input);
    return { status: "success" };
  } catch (error) {
    return mapActionError(error, "createClientServiceAction");
  }
}
