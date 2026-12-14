"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { archiveGoal, createGoal } from "@/lib/cockpit/goals";
import { AppError } from "@/lib/errors";

export interface GoalActionResult {
  status: "success" | "error";
  message?: string;
}

async function run(label: string, work: () => Promise<void>): Promise<GoalActionResult> {
  try {
    await work(); // createGoal/archiveGoal exigem acesso executivo
    revalidatePath("/cockpit");
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message };
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error(`${label}: erro inesperado`, error);
    return { status: "error", message: "Não foi possível salvar." };
  }
}

export async function createGoalAction(input: unknown) {
  return run("createGoalAction", () => createGoal(input));
}

export async function archiveGoalAction(id: unknown) {
  return run("archiveGoalAction", () => archiveGoal(id));
}
