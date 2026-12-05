import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";
import type { Tables } from "@/types/database";

export type ProductionStage = Tables<"production_stages">;
export type ProductionTask = Tables<"production_tasks">;
export type ProductionTaskComment = Tables<"production_task_comments">;

async function resolveProfileNames(
  supabase: Awaited<ReturnType<typeof createSupabaseClient>>,
  organizationId: string,
  ids: string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name")
    .eq("organization_id", organizationId)
    .in("id", ids);
  if (error) {
    logSupabaseError("production.resolveProfileNames", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar responsáveis.", error);
  }
  return new Map(data.map((row) => [row.id, row.name]));
}

// Etapas do Kanban de produção, ordenadas — compartilhadas por todos os
// clientes da organização (docs/specs/04-production.md §1). Por padrão
// somente ativas (board); passe includeInactive para a tela de
// configurações, que também lista as desativadas.
export async function listProductionStages(
  options: { includeInactive?: boolean } = {},
): Promise<ProductionStage[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  let query = supabase
    .from("production_stages")
    .select("*")
    .eq("organization_id", organizationId);
  if (!options.includeInactive) {
    query = query.eq("active", true);
  }
  const { data, error } = await query.order("position", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar etapas de produção.", error);
  }
  return data;
}

export interface ProductionBoardCard {
  id: string;
  title: string;
  contentType: string | null;
  priority: ProductionTask["priority"];
  productionDeadline: string | null;
  captureDate: string | null;
  publishDate: string | null;
  responsibleName: string | null;
  recurrenceType: ProductionTask["recurrence_type"];
  stageId: string;
  createdAt: string;
}

export interface ProductionBoardColumn {
  stage: ProductionStage;
  taskCount: number;
  cards: ProductionBoardCard[];
}

export interface ProductionBoard {
  clientId: string;
  columns: ProductionBoardColumn[];
}

// Carrega o board inteiro do cliente em poucas consultas (mesmo racional
// de getPipelineBoard): 1 stages + 1 tasks (todas as colunas) + 1 lookup
// em lote de responsáveis.
export async function getProductionBoard(clientId: string): Promise<ProductionBoard> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const stages = await listProductionStages();

  const { data: tasks, error: tasksError } = await supabase
    .from("production_tasks")
    .select(
      "id, title, content_type, priority, production_deadline, capture_date, publish_date, responsible_profile_id, recurrence_type, stage_id, created_at",
    )
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (tasksError) {
    logSupabaseError("production.getProductionBoard:production_tasks", tasksError);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefas de produção.", tasksError);
  }

  const responsibleIds = [
    ...new Set(
      tasks
        .map((task) => task.responsible_profile_id)
        .filter((id): id is string => id != null),
    ),
  ];
  const responsibleNames = await resolveProfileNames(supabase, organizationId, responsibleIds);

  const columns: ProductionBoardColumn[] = stages.map((stage) => {
    const stageTasks = tasks.filter((task) => task.stage_id === stage.id);
    const cards: ProductionBoardCard[] = stageTasks.map((task) => ({
      id: task.id,
      title: task.title,
      contentType: task.content_type,
      priority: task.priority,
      productionDeadline: task.production_deadline,
      captureDate: task.capture_date,
      publishDate: task.publish_date,
      responsibleName: task.responsible_profile_id
        ? (responsibleNames.get(task.responsible_profile_id) ?? null)
        : null,
      recurrenceType: task.recurrence_type,
      stageId: stage.id,
      createdAt: task.created_at,
    }));
    return { stage, taskCount: stageTasks.length, cards };
  });

  return { clientId, columns };
}

export interface ProductionTaskListFilters {
  clientId?: string;
  responsibleProfileId?: string;
  priority?: ProductionTask["priority"];
  stageId?: string;
  dueBefore?: string;
  includeArchived?: boolean;
  publishDateFrom?: string;
  publishDateTo?: string;
  captureDateFrom?: string;
  captureDateTo?: string;
}

export interface ProductionTaskListItem {
  id: string;
  title: string;
  contentType: string | null;
  priority: ProductionTask["priority"];
  productionDeadline: string | null;
  captureDate: string | null;
  publishDate: string | null;
  recurrenceType: ProductionTask["recurrence_type"];
  archivedAt: string | null;
  createdAt: string;
  clientId: string;
  clientName: string | null;
  stageId: string;
  stageName: string | null;
  stagePosition: number;
  isFinalStage: boolean;
  responsibleProfileId: string | null;
  responsibleName: string | null;
}

// Listagem plana entre clientes, usada pela visão consolidada, "Minhas
// tarefas", filtros, calendário editorial e indicadores — todas estas
// telas leem a mesma fonte (production_tasks), nunca uma estrutura
// duplicada (instrução explícita do usuário).
export async function listProductionTasks(
  filters: ProductionTaskListFilters = {},
): Promise<ProductionTaskListItem[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const stages = await listProductionStages({ includeInactive: true });
  const maxPosition = stages.reduce((max, s) => Math.max(max, s.position), 0);
  const stageById = new Map(stages.map((s) => [s.id, s]));

  let query = supabase
    .from("production_tasks")
    .select(
      "id, title, content_type, priority, production_deadline, capture_date, publish_date, recurrence_type, archived_at, created_at, client_id, stage_id, responsible_profile_id",
    )
    .eq("organization_id", organizationId);

  if (!filters.includeArchived) query = query.is("archived_at", null);
  if (filters.clientId) query = query.eq("client_id", filters.clientId);
  if (filters.responsibleProfileId) query = query.eq("responsible_profile_id", filters.responsibleProfileId);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.stageId) query = query.eq("stage_id", filters.stageId);
  if (filters.dueBefore) query = query.lte("production_deadline", filters.dueBefore);
  if (filters.publishDateFrom) query = query.gte("publish_date", filters.publishDateFrom);
  if (filters.publishDateTo) query = query.lte("publish_date", filters.publishDateTo);
  if (filters.captureDateFrom) query = query.gte("capture_date", filters.captureDateFrom);
  if (filters.captureDateTo) query = query.lte("capture_date", filters.captureDateTo);

  const { data: tasks, error } = await query.order("production_deadline", {
    ascending: true,
    nullsFirst: false,
  });

  if (error) {
    logSupabaseError("production.listProductionTasks", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefas de produção.", error);
  }

  const clientIds = [...new Set(tasks.map((t) => t.client_id))];
  const { data: clients, error: clientsError } = clientIds.length
    ? await supabase.from("clients").select("id, trade_name").in("id", clientIds)
    : { data: [] as { id: string; trade_name: string }[], error: null };
  if (clientsError) {
    logSupabaseError("production.listProductionTasks:clients", clientsError);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", clientsError);
  }
  const clientNames = new Map(clients.map((c) => [c.id, c.trade_name]));

  const responsibleIds = [
    ...new Set(tasks.map((t) => t.responsible_profile_id).filter((id): id is string => id != null)),
  ];
  const responsibleNames = await resolveProfileNames(supabase, organizationId, responsibleIds);

  return tasks.map((task) => {
    const stage = stageById.get(task.stage_id);
    return {
      id: task.id,
      title: task.title,
      contentType: task.content_type,
      priority: task.priority,
      productionDeadline: task.production_deadline,
      captureDate: task.capture_date,
      publishDate: task.publish_date,
      recurrenceType: task.recurrence_type,
      archivedAt: task.archived_at,
      createdAt: task.created_at,
      clientId: task.client_id,
      clientName: clientNames.get(task.client_id) ?? null,
      stageId: task.stage_id,
      stageName: stage?.name ?? null,
      stagePosition: stage?.position ?? 0,
      isFinalStage: stage ? stage.position === maxPosition : false,
      responsibleProfileId: task.responsible_profile_id,
      responsibleName: task.responsible_profile_id
        ? (responsibleNames.get(task.responsible_profile_id) ?? null)
        : null,
    };
  });
}

export { computeProductionTaskIndicators, type ProductionTaskIndicators } from "@/lib/production/indicators";

export async function getProductionTaskById(taskId: string): Promise<ProductionTask> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("production_tasks")
    .select("*")
    .eq("id", taskId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefa.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Tarefa não encontrada.");
  }
  return data;
}

export interface ProductionTaskCommentWithAuthor extends ProductionTaskComment {
  authorName: string | null;
}

export async function listProductionTaskComments(
  taskId: string,
): Promise<ProductionTaskCommentWithAuthor[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("production_task_comments")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar comentários.", error);
  }

  const authorIds = [...new Set(data.map((comment) => comment.author_profile_id))];
  const authorNames = await resolveProfileNames(supabase, organizationId, authorIds);

  return data.map((comment) => ({
    ...comment,
    authorName: authorNames.get(comment.author_profile_id) ?? null,
  }));
}
