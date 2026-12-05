import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import {
  createProductionTaskSchema,
  updateProductionTaskSchema,
  moveProductionTaskSchema,
  addProductionTaskCommentSchema,
  archiveProductionTaskSchema,
  createProductionStageSchema,
  updateProductionStageSchema,
  reorderProductionStagesSchema,
  deleteProductionStageSchema,
} from "@/lib/production/schemas";
import type {
  ProductionTask,
  ProductionTaskComment,
  ProductionStage,
} from "@/lib/production/queries";
import type { TablesUpdate } from "@/types/database";

export async function createProductionTask(input: unknown): Promise<ProductionTask> {
  const parsed = createProductionTaskSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("production_tasks")
    .insert({
      organization_id: organizationId,
      client_id: parsed.clientId,
      stage_id: parsed.stageId,
      responsible_profile_id: parsed.responsibleProfileId ?? null,
      title: parsed.title,
      description: parsed.description ?? null,
      script: parsed.script ?? null,
      content_type: parsed.contentType ?? null,
      priority: parsed.priority,
      production_deadline: parsed.productionDeadline ?? null,
      capture_date: parsed.captureDate ?? null,
      publish_date: parsed.publishDate ?? null,
      drive_links: parsed.driveLinks,
      recurrence_type: parsed.recurrenceType,
    })
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar tarefa de produção.", error);
  }
  return data;
}

// Nunca atualiza stage_id aqui — mudança de etapa só via
// moveProductionTaskToStage (RPC que grava histórico, CLAUDE.md §9).
export async function updateProductionTask(input: unknown): Promise<ProductionTask> {
  const parsed = updateProductionTaskSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const patch: TablesUpdate<"production_tasks"> = {};
  if (parsed.responsibleProfileId !== undefined) patch.responsible_profile_id = parsed.responsibleProfileId;
  if (parsed.title !== undefined) patch.title = parsed.title;
  if (parsed.description !== undefined) patch.description = parsed.description;
  if (parsed.script !== undefined) patch.script = parsed.script;
  if (parsed.contentType !== undefined) patch.content_type = parsed.contentType;
  if (parsed.priority !== undefined) patch.priority = parsed.priority;
  if (parsed.productionDeadline !== undefined) patch.production_deadline = parsed.productionDeadline;
  if (parsed.captureDate !== undefined) patch.capture_date = parsed.captureDate;
  if (parsed.publishDate !== undefined) patch.publish_date = parsed.publishDate;
  if (parsed.driveLinks !== undefined) patch.drive_links = parsed.driveLinks;
  if (parsed.recurrenceType !== undefined) patch.recurrence_type = parsed.recurrenceType;

  const { data, error } = await supabase
    .from("production_tasks")
    .update(patch)
    .eq("id", parsed.taskId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar tarefa.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Tarefa não encontrada.");
  }
  return data;
}

export async function moveProductionTaskToStage(input: unknown): Promise<ProductionTask> {
  const parsed = moveProductionTaskSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("move_production_task_to_stage", {
    p_task_id: parsed.taskId,
    p_target_stage_id: parsed.targetStageId,
  });

  if (error) throw mapQarvonError(error, "Falha ao mover tarefa.");
  return data;
}

export async function addProductionTaskComment(input: unknown): Promise<ProductionTaskComment> {
  const parsed = addProductionTaskCommentSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Sessão expirada.");
  }

  const { data, error } = await supabase
    .from("production_task_comments")
    .insert({
      organization_id: organizationId,
      task_id: parsed.taskId,
      author_profile_id: user.id,
      body: parsed.body,
    })
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao adicionar comentário.", error);
  }
  return data;
}

// "Exclusão" = arquivamento (archived_at), nunca DELETE — CLAUDE.md §6.
export async function archiveProductionTask(input: unknown): Promise<ProductionTask> {
  const parsed = archiveProductionTaskSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("production_tasks")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", parsed.taskId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao arquivar tarefa.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Tarefa não encontrada.");
  }
  return data;
}

export async function unarchiveProductionTask(input: unknown): Promise<ProductionTask> {
  const parsed = archiveProductionTaskSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("production_tasks")
    .update({ archived_at: null })
    .eq("id", parsed.taskId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao restaurar tarefa.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Tarefa não encontrada.");
  }
  return data;
}

export async function createProductionStage(input: unknown): Promise<ProductionStage> {
  const parsed = createProductionStageSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("create_production_stage", {
    p_name: parsed.name,
  });

  if (error) throw mapQarvonError(error, "Falha ao criar etapa.");
  return data;
}

export async function updateProductionStage(input: unknown): Promise<ProductionStage> {
  const parsed = updateProductionStageSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase.rpc("update_production_stage", {
    p_stage_id: parsed.stageId,
    p_name: parsed.name ?? null,
    p_active: parsed.active ?? null,
  });

  if (error) throw mapQarvonError(error, "Falha ao atualizar etapa.");
  return data;
}

export async function reorderProductionStages(input: unknown): Promise<void> {
  const parsed = reorderProductionStagesSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { error } = await supabase.rpc("reorder_production_stages", {
    p_stage_ids: parsed.stageIds,
  });

  if (error) throw mapQarvonError(error, "Falha ao reordenar etapas.");
}

export async function deleteProductionStage(input: unknown): Promise<void> {
  const parsed = deleteProductionStageSchema.parse(input);
  const supabase = await createSupabaseClient();

  const { error } = await supabase.rpc("delete_production_stage", {
    p_stage_id: parsed.stageId,
    p_reassign_to_stage_id: parsed.reassignToStageId ?? null,
  });

  if (error) throw mapQarvonError(error, "Falha ao excluir etapa.");
}
