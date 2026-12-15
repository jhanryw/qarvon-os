"use server";

import { CHECKLIST_MANUAL } from "@/lib/finance/checklist";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import {
  correctPayment,
  createEntry,
  removeEntry,
  reversePayment,
  createRecurringEntry,
  createTransfer,
  editRecurrence,
  interruptSeries,
  setChecklistConfirmation,
  saveClientLtv,
  reverseTransfer,
  setOpeningBalance,
  updateCategory,
  updateEntry,
} from "@/lib/finance/entries";
import { AppError } from "@/lib/errors";

export interface EntryActionResult {
  status: "success" | "error";
  message?: string;
}

async function run(work: (input: unknown) => Promise<void>, input: unknown): Promise<EntryActionResult> {
  try {
    await requirePermission("finance");
    await work(input);
    revalidatePath("/financeiro", "layout");
    revalidatePath("/clientes/[id]", "page");
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message };
    if (error instanceof AppError) return { status: "error", message: error.message };
    console.error("ação financeira: erro inesperado", error);
    return { status: "error", message: "Não foi possível concluir a operação." };
  }
}

export async function createEntryAction(input: unknown) {
  return run(createEntry, input);
}
export async function updateEntryAction(input: unknown) {
  return run(updateEntry, input);
}
export async function createRecurringEntryAction(input: unknown) {
  return run(createRecurringEntry, input);
}
export async function setOpeningBalanceAction(input: unknown) {
  return run(setOpeningBalance, input);
}
export async function createTransferAction(input: unknown) {
  return run(createTransfer, input);
}
export async function reverseTransferAction(id: unknown) {
  return run((v) => reverseTransfer(z.string().uuid().parse(v)), id);
}
export async function updateCategoryAction(input: unknown) {
  return run(updateCategory, input);
}
export async function editRecurrenceAction(input: unknown) {
  return run(editRecurrence, input);
}
export async function saveClientLtvAction(input: unknown) {
  return run(saveClientLtv, input);
}
export async function interruptSeriesAction(templateId: unknown) {
  return run((v) => interruptSeries(z.string().uuid().parse(v)), templateId);
}
export async function setChecklistAction(item: unknown, done: unknown) {
  return run(async (input) => {
    const v = z.object({ item: z.enum(CHECKLIST_MANUAL), done: z.boolean() }).parse(input);
    await setChecklistConfirmation(v.item, v.done);
  }, { item, done });
}
export async function correctPaymentAction(input: unknown) {
  return run(correctPayment, input);
}
export async function reversePaymentAction(input: unknown) {
  return run(reversePayment, input);
}
export async function removeEntryAction(input: unknown) {
  return run(removeEntry, input);
}
