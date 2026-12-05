import { z } from "zod";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
const RECURRENCES = ["NONE", "WEEKLY", "BIWEEKLY", "MONTHLY"] as const;

export const createProductionTaskSchema = z.object({
  clientId: z.string().uuid(),
  stageId: z.string().uuid(),
  responsibleProfileId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1, "Título é obrigatório").max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  script: z.string().trim().max(10000).optional().nullable(),
  contentType: z.string().trim().max(80).optional().nullable(),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  productionDeadline: z.string().trim().min(1).optional().nullable(),
  captureDate: z.string().trim().min(1).optional().nullable(),
  publishDate: z.string().trim().min(1).optional().nullable(),
  driveLinks: z.array(z.string().trim().url()).max(20).default([]),
  recurrenceType: z.enum(RECURRENCES).default("NONE"),
});
export type CreateProductionTaskInput = z.infer<typeof createProductionTaskSchema>;

export const updateProductionTaskSchema = z.object({
  taskId: z.string().uuid(),
  responsibleProfileId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional().nullable(),
  script: z.string().trim().max(10000).optional().nullable(),
  contentType: z.string().trim().max(80).optional().nullable(),
  priority: z.enum(PRIORITIES).optional(),
  productionDeadline: z.string().trim().min(1).optional().nullable(),
  captureDate: z.string().trim().min(1).optional().nullable(),
  publishDate: z.string().trim().min(1).optional().nullable(),
  driveLinks: z.array(z.string().trim().url()).max(20).optional(),
  recurrenceType: z.enum(RECURRENCES).optional(),
});
export type UpdateProductionTaskInput = z.infer<typeof updateProductionTaskSchema>;

export const moveProductionTaskSchema = z.object({
  taskId: z.string().uuid(),
  targetStageId: z.string().uuid(),
});
export type MoveProductionTaskInput = z.infer<typeof moveProductionTaskSchema>;

export const addProductionTaskCommentSchema = z.object({
  taskId: z.string().uuid(),
  body: z.string().trim().min(1, "Comentário não pode ser vazio.").max(4000),
});
export type AddProductionTaskCommentInput = z.infer<typeof addProductionTaskCommentSchema>;

export const archiveProductionTaskSchema = z.object({
  taskId: z.string().uuid(),
});
export type ArchiveProductionTaskInput = z.infer<typeof archiveProductionTaskSchema>;

export const createProductionStageSchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório").max(80),
});
export type CreateProductionStageInput = z.infer<typeof createProductionStageSchema>;

export const updateProductionStageSchema = z.object({
  stageId: z.string().uuid(),
  name: z.string().trim().min(1).max(80).optional().nullable(),
  active: z.boolean().optional().nullable(),
});
export type UpdateProductionStageInput = z.infer<typeof updateProductionStageSchema>;

export const reorderProductionStagesSchema = z.object({
  stageIds: z.array(z.string().uuid()).min(1),
});
export type ReorderProductionStagesInput = z.infer<typeof reorderProductionStagesSchema>;

export const deleteProductionStageSchema = z.object({
  stageId: z.string().uuid(),
  reassignToStageId: z.string().uuid().optional().nullable(),
});
export type DeleteProductionStageInput = z.infer<typeof deleteProductionStageSchema>;

export const listProductionTasksFiltersSchema = z.object({
  clientId: z.string().uuid().optional(),
  responsibleProfileId: z.string().uuid().optional(),
  priority: z.enum(PRIORITIES).optional(),
  stageId: z.string().uuid().optional(),
  dueBefore: z.string().trim().min(1).optional(),
  includeArchived: z.boolean().default(false),
});
export type ListProductionTasksFilters = z.infer<typeof listProductionTasksFiltersSchema>;
