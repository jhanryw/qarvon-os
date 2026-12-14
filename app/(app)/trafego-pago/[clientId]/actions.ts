"use server";

import { requirePermission } from "@/lib/auth/require-permission";
import { z } from "zod";
import { AppError, type AppErrorCode } from "@/lib/errors";
import {
  addBudgetPeriodAdjustment,
  closeBudgetPeriod,
  createBudgetPeriod,
  createOptimizationLog,
  deleteReportTemplate,
  saveReportTemplate,
  updateOptimizationLogNotes,
} from "@/lib/meta-marketing/mutations";
import type { OptimizationLog, ReportTemplate } from "@/lib/meta-marketing/queries";
import type { BudgetPeriod } from "@/lib/meta-marketing/types";

interface ActionResult<T = undefined> {
  success: boolean;
  message?: string;
  data?: T;
}

function friendlyMessage(code: AppErrorCode): string {
  switch (code) {
    case "BUDGET_PERIOD_OVERLAP":
      return "Já existe um período de verba ativo cobrindo uma das contas selecionadas nesse intervalo.";
    case "BUDGET_PERIOD_MIXED_CURRENCY":
      return "As contas selecionadas têm moedas diferentes — um período de verba só pode cobrir contas da mesma moeda.";
    case "VALIDATION_ERROR":
      return "Verifique os dados informados.";
    case "NOT_FOUND":
      return "Registro não encontrado.";
    case "NO_ACCESS":
      return "Você não tem permissão para esta ação.";
    case "DATABASE_ERROR":
      return "Falha ao salvar/consultar dados de tráfego pago no banco de dados.";
    default:
      return "Não foi possível completar a operação. Tente novamente.";
  }
}

function mapError<T>(error: unknown, logLabel: string): ActionResult<T> {
  if (error instanceof z.ZodError) {
    return { success: false, message: error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (error instanceof AppError) {
    const base = friendlyMessage(error.code);
    const message = error.correlationId ? `${base} (ref: ${error.correlationId})` : base;
    return { success: false, message };
  }
  console.error(`${logLabel}: erro inesperado`, error);
  return { success: false, message: "Não foi possível completar a operação. Tente novamente." };
}

export async function createBudgetPeriodAction(input: unknown): Promise<ActionResult<BudgetPeriod>> {
  try {
    await requirePermission("traffic.write");
    const data = await createBudgetPeriod(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "createBudgetPeriodAction");
  }
}

export async function addBudgetPeriodAdjustmentAction(input: unknown): Promise<ActionResult<BudgetPeriod>> {
  try {
    await requirePermission("traffic.write");
    const data = await addBudgetPeriodAdjustment(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "addBudgetPeriodAdjustmentAction");
  }
}

export async function closeBudgetPeriodAction(input: unknown): Promise<ActionResult<BudgetPeriod>> {
  try {
    await requirePermission("traffic.write");
    const data = await closeBudgetPeriod(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "closeBudgetPeriodAction");
  }
}

export async function createOptimizationLogAction(input: unknown): Promise<ActionResult<OptimizationLog>> {
  try {
    await requirePermission("traffic.write");
    const data = await createOptimizationLog(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "createOptimizationLogAction");
  }
}

export async function updateOptimizationLogNotesAction(input: unknown): Promise<ActionResult<OptimizationLog>> {
  try {
    await requirePermission("traffic.write");
    const data = await updateOptimizationLogNotes(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "updateOptimizationLogNotesAction");
  }
}

export async function saveReportTemplateAction(input: unknown): Promise<ActionResult<ReportTemplate>> {
  try {
    await requirePermission("traffic.write");
    const data = await saveReportTemplate(input);
    return { success: true, data };
  } catch (error) {
    return mapError(error, "saveReportTemplateAction");
  }
}

export async function deleteReportTemplateAction(input: unknown): Promise<ActionResult> {
  try {
    await requirePermission("traffic.write");
    await deleteReportTemplate(input);
    return { success: true };
  } catch (error) {
    return mapError(error, "deleteReportTemplateAction");
  }
}
