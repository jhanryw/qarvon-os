"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  createProductionTask,
  updateProductionTask,
  moveProductionTaskToStage,
  addProductionTaskComment,
  archiveProductionTask,
  unarchiveProductionTask,
  deleteProductionTask,
  deleteProductionTaskComment,
  createProductionStage,
  updateProductionStage,
  reorderProductionStages,
  deleteProductionStage,
} from "@/lib/production/mutations";
import {
  getProductionTaskById,
  listProductionTaskComments,
  type ProductionTask,
  type ProductionTaskCommentWithAuthor,
} from "@/lib/production/queries";
import {
  parseCreateProductionTaskFormData,
  parseUpdateProductionTaskFormData,
  parseAddProductionTaskCommentFormData,
} from "@/lib/production/form";
import { AppError, type AppErrorCode } from "@/lib/errors";

// Mesmo padrão de lib/pipeline/actions.ts: resultado tipado em vez de
// lançar, já que Server Actions chamadas via useTransition/useActionState
// redigem detalhes do erro ao cruzar para o client em produção.
export interface ProductionActionResult {
  success: boolean;
  message?: string;
  code?: AppErrorCode;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "NOT_FOUND":
      return "Tarefa não encontrada.";
    case "STAGE_INACTIVE":
      return "Esta etapa está desativada.";
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    case "STAGE_PROTECTED":
      return "Esta é a última etapa ativa — não é possível desativar ou excluir.";
    case "REASSIGN_STAGE_REQUIRED":
      return "Esta etapa tem tarefas. Escolha uma etapa de destino para elas.";
    case "HAS_DEPENDENCIES":
      return "Esta tarefa já tem comentários ou histórico — arquive-a em vez de excluir.";
    default:
      return "Não foi possível concluir a operação. Tente novamente.";
  }
}

function toResult(error: unknown, logLabel: string): ProductionActionResult {
  if (error instanceof z.ZodError) {
    return {
      success: false,
      message: error.issues[0]?.message ?? "Dados inválidos.",
      code: "VALIDATION_ERROR",
    };
  }
  if (error instanceof AppError) {
    if (error.code === "UNAUTHENTICATED" || error.code === "NO_ACCESS") {
      return { success: false, message: "Sessão expirada. Recarregue a página.", code: error.code };
    }
    return { success: false, message: friendlyMessage(error.code), code: error.code };
  }
  console.error(`${logLabel}: erro inesperado`, error);
  return { success: false, message: "Não foi possível concluir a operação. Tente novamente." };
}

export async function moveProductionTaskAction(input: unknown): Promise<ProductionActionResult> {
  try {
    await moveProductionTaskToStage(input);
    return { success: true };
  } catch (error) {
    return toResult(error, "moveProductionTaskAction");
  }
}

export interface ProductionTaskFormActionState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
}

function mapFormError(error: unknown, logLabel: string): ProductionTaskFormActionState {
  if (error instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return { status: "error", message: "Verifique os campos destacados.", fieldErrors };
  }
  if (error instanceof AppError) {
    return { status: "error", message: friendlyMessage(error.code) };
  }
  console.error(`${logLabel}: erro inesperado`, error);
  return { status: "error", message: "Não foi possível salvar. Tente novamente." };
}

export async function createProductionTaskAction(
  clientId: string,
  _prevState: ProductionTaskFormActionState,
  formData: FormData,
): Promise<ProductionTaskFormActionState> {
  try {
    const input = parseCreateProductionTaskFormData(formData);
    await createProductionTask({ ...input, clientId });
    revalidatePath(`/producao/${clientId}`);
    revalidatePath(`/producao/${clientId}/roteiros`);
    return { status: "success" };
  } catch (error) {
    return mapFormError(error, "createProductionTaskAction");
  }
}

export interface LoadProductionTaskResult {
  status: "success" | "error";
  message?: string;
  task?: ProductionTask;
  comments?: ProductionTaskCommentWithAuthor[];
}

export async function loadProductionTaskAction(taskId: string): Promise<LoadProductionTaskResult> {
  try {
    const [task, comments] = await Promise.all([
      getProductionTaskById(taskId),
      listProductionTaskComments(taskId),
    ]);
    return { status: "success", task, comments };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error.code) };
    }
    console.error("loadProductionTaskAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar a tarefa." };
  }
}

export async function addProductionTaskCommentAction(
  taskId: string,
  _prevState: ProductionTaskFormActionState,
  formData: FormData,
): Promise<ProductionTaskFormActionState> {
  try {
    const input = parseAddProductionTaskCommentFormData(formData);
    await addProductionTaskComment({ ...input, taskId });
    return { status: "success" };
  } catch (error) {
    return mapFormError(error, "addProductionTaskCommentAction");
  }
}

export async function updateProductionTaskAction(
  taskId: string,
  clientId: string,
  _prevState: ProductionTaskFormActionState,
  formData: FormData,
): Promise<ProductionTaskFormActionState> {
  try {
    const input = parseUpdateProductionTaskFormData(formData);
    await updateProductionTask({ ...input, taskId });
    revalidatePath(`/producao/${clientId}`);
    revalidatePath(`/producao/${clientId}/roteiros`);
    revalidatePath("/producao/todas");
    revalidatePath("/producao/minhas-tarefas");
    revalidatePath("/producao/calendario");
    return { status: "success" };
  } catch (error) {
    return mapFormError(error, "updateProductionTaskAction");
  }
}

export async function archiveProductionTaskAction(
  taskId: string,
  clientId: string,
): Promise<ProductionActionResult> {
  try {
    await archiveProductionTask({ taskId });
    revalidatePath(`/producao/${clientId}`);
    revalidatePath(`/producao/${clientId}/roteiros`);
    revalidatePath("/producao/todas");
    revalidatePath("/producao/minhas-tarefas");
    return { success: true };
  } catch (error) {
    return toResult(error, "archiveProductionTaskAction");
  }
}

export async function unarchiveProductionTaskAction(
  taskId: string,
  clientId: string,
): Promise<ProductionActionResult> {
  try {
    await unarchiveProductionTask({ taskId });
    revalidatePath(`/producao/${clientId}`);
    revalidatePath(`/producao/${clientId}/roteiros`);
    revalidatePath("/producao/todas");
    return { success: true };
  } catch (error) {
    return toResult(error, "unarchiveProductionTaskAction");
  }
}

// Exclusão definitiva, só quando a tarefa não tem comentário/histórico
// ainda (FK RESTRICT rejeita e vira HAS_DEPENDENCIES) — "arquivar"
// continua sendo o caminho para uma tarefa que já tem histórico.
export async function deleteProductionTaskAction(
  taskId: string,
  clientId: string,
): Promise<ProductionActionResult> {
  try {
    await deleteProductionTask(taskId);
    revalidatePath(`/producao/${clientId}`);
    revalidatePath(`/producao/${clientId}/roteiros`);
    revalidatePath("/producao/todas");
    revalidatePath("/producao/minhas-tarefas");
    return { success: true };
  } catch (error) {
    return toResult(error, "deleteProductionTaskAction");
  }
}

export async function deleteProductionTaskCommentAction(
  commentId: string,
): Promise<ProductionActionResult> {
  try {
    await deleteProductionTaskComment(commentId);
    return { success: true };
  } catch (error) {
    return toResult(error, "deleteProductionTaskCommentAction");
  }
}

// Reposiciona data de captação/publicação a partir do calendário editorial
// (drag entre dias) — mesma tarefa, mesma fonte (production_tasks), sem
// estrutura paralela.
export async function moveProductionTaskDateAction(
  taskId: string,
  field: "captureDate" | "publishDate",
  newDate: string,
): Promise<ProductionActionResult> {
  try {
    await updateProductionTask({ taskId, [field]: newDate });
    revalidatePath("/producao/calendario");
    return { success: true };
  } catch (error) {
    return toResult(error, "moveProductionTaskDateAction");
  }
}

export async function createProductionStageAction(
  _prevState: ProductionTaskFormActionState,
  formData: FormData,
): Promise<ProductionTaskFormActionState> {
  try {
    const name = formData.get("name");
    await createProductionStage({ name: typeof name === "string" ? name : "" });
    revalidatePath("/configuracoes/producao");
    revalidatePath("/producao");
    return { status: "success" };
  } catch (error) {
    return mapFormError(error, "createProductionStageAction");
  }
}

export async function updateProductionStageAction(
  stageId: string,
  input: { name?: string | null; active?: boolean | null },
): Promise<ProductionActionResult> {
  try {
    await updateProductionStage({ stageId, ...input });
    revalidatePath("/configuracoes/producao");
    revalidatePath("/producao");
    return { success: true };
  } catch (error) {
    return toResult(error, "updateProductionStageAction");
  }
}

export async function reorderProductionStagesAction(
  stageIds: string[],
): Promise<ProductionActionResult> {
  try {
    await reorderProductionStages({ stageIds });
    revalidatePath("/configuracoes/producao");
    revalidatePath("/producao");
    return { success: true };
  } catch (error) {
    return toResult(error, "reorderProductionStagesAction");
  }
}

export async function deleteProductionStageAction(
  stageId: string,
  reassignToStageId: string | null,
): Promise<ProductionActionResult> {
  try {
    await deleteProductionStage({ stageId, reassignToStageId });
    revalidatePath("/configuracoes/producao");
    revalidatePath("/producao");
    return { success: true };
  } catch (error) {
    return toResult(error, "deleteProductionStageAction");
  }
}
