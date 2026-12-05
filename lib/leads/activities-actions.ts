"use server";

import { z } from "zod";
import { listLeadActivities, createLeadActivity, type LeadActivity } from "@/lib/leads/activities";
import { AppError } from "@/lib/errors";

export interface ListLeadActivitiesResult {
  status: "success" | "error";
  activities?: LeadActivity[];
  message?: string;
}

export async function listLeadActivitiesAction(leadId: string): Promise<ListLeadActivitiesResult> {
  try {
    const activities = await listLeadActivities(leadId);
    return { status: "success", activities };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: error.message };
    }
    console.error("listLeadActivitiesAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar o histórico." };
  }
}

export interface CreateLeadActivityResult {
  status: "success" | "error";
  message?: string;
}

export async function createLeadActivityAction(input: unknown): Promise<CreateLeadActivityResult> {
  try {
    await createLeadActivity(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: "Não foi possível registrar a interação." };
    }
    console.error("createLeadActivityAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível registrar a interação." };
  }
}
