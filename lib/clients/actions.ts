"use server";

import { getTenantContext } from "@/lib/auth/tenant-context";
import { requirePermission } from "@/lib/auth/require-permission";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createClient as createClientRecord,
  updateClient,
  createClientService,
  setServiceTypeDefaultCategory,
  setServiceTypePricing,
  endClientService,
  changeClientServiceAmount,
  setClientInternal,
} from "@/lib/clients/mutations";
import {
  parseCreateClientFormData,
  parseCreateClientServiceFormData,
} from "@/lib/clients/form";
import { AppError, type AppErrorCode } from "@/lib/errors";
import type { ServiceType } from "@/lib/clients/queries";
import {
  listClientAlignmentMeetings,
  createClientAlignmentMeeting,
  setClientFollowUpFrequency,
  computeFollowUpStatus,
  type ClientAlignmentMeeting,
  type FollowUpStatus,
} from "@/lib/clients/alignments";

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
    case "HAS_DEPENDENCIES":
      return "Este cliente tem registros vinculados e não pode ser excluído.";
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
    await requirePermission("clients.write");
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
    await requirePermission("clients.write");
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
    await requirePermission("clients.write");
    const input = parseCreateClientServiceFormData(formData);
    await createClientService(clientId, input);
    return { status: "success" };
  } catch (error) {
    return mapActionError(error, "createClientServiceAction");
  }
}

export interface SetServiceTypeDefaultCategoryResult {
  status: "success" | "error";
  message?: string;
  serviceType?: ServiceType;
}

export async function setServiceTypeDefaultCategoryAction(
  serviceTypeId: string,
  categoryId: string | null,
): Promise<SetServiceTypeDefaultCategoryResult> {
  try {
    await requirePermission("finance");
    const serviceType = await setServiceTypeDefaultCategory(serviceTypeId, categoryId);
    return { status: "success", serviceType };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error.code) };
    }
    console.error("setServiceTypeDefaultCategoryAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível salvar a categoria padrão." };
  }
}

export async function endClientServiceAction(input: unknown): Promise<{ status: "success" | "error"; message?: string }> {
  try {
    await requirePermission("clients.write");
    await endClientService(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: error.message };
    return { status: "error", message: "Dados inválidos." };
  }
}

export async function changeClientServiceAmountAction(input: unknown): Promise<{ status: "success" | "error"; message?: string }> {
  try {
    await requirePermission("clients.write");
    await changeClientServiceAmount(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: error.message };
    return { status: "error", message: "Dados inválidos." };
  }
}

export async function setServiceTypePricingAction(input: unknown): Promise<SetServiceTypeDefaultCategoryResult> {
  try {
    await requirePermission("finance");
    const serviceType = await setServiceTypePricing(input);
    return { status: "success", serviceType };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("setServiceTypePricingAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível salvar o catálogo." };
  }
}

export interface ListClientAlignmentMeetingsResult {
  status: "success" | "error";
  message?: string;
  meetings?: ClientAlignmentMeeting[];
  followUp?: FollowUpStatus;
  followUpFrequencyDays?: number | null;
}

export async function listClientAlignmentMeetingsAction(
  clientId: string,
  followUpFrequencyDays: number | null,
): Promise<ListClientAlignmentMeetingsResult> {
  try {
    const meetings = await listClientAlignmentMeetings(clientId);
    const followUp = computeFollowUpStatus(
      followUpFrequencyDays,
      meetings[0]?.occurredAt ?? null,
      (await getTenantContext()).organization.timezone,
    );
    return { status: "success", meetings, followUp, followUpFrequencyDays };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error.code) };
    }
    console.error("listClientAlignmentMeetingsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar as reuniões de alinhamento." };
  }
}

export interface ClientActionResult {
  status: "success" | "error";
  message?: string;
}

export async function createClientAlignmentMeetingAction(input: unknown): Promise<ClientActionResult> {
  try {
    await requirePermission("clients.write");
    await createClientAlignmentMeeting(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error.code) };
    }
    console.error("createClientAlignmentMeetingAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível registrar a reunião de alinhamento." };
  }
}

export async function setClientFollowUpFrequencyAction(input: unknown): Promise<ClientActionResult> {
  try {
    await requirePermission("clients.write");
    await setClientFollowUpFrequency(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error.code) };
    }
    console.error("setClientFollowUpFrequencyAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível salvar a frequência de acompanhamento." };
  }
}

export async function setClientInternalAction(input: unknown): Promise<ClientActionResult> {
  try {
    await requirePermission("clients.classify");
    await setClientInternal(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) {
      return {
        status: "error",
        message:
          error.code === "CLIENT_HAS_COMMERCIAL_HISTORY"
            ? "Este cliente já tem contratos, cobranças, serviços ou negócios. Contas internas precisam ser um cadastro sem histórico comercial."
            : "Não foi possível alterar a classificação da conta.",
      };
    }
    return { status: "error", message: "Não foi possível alterar a classificação da conta." };
  }
}
