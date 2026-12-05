"use server";

import { z } from "zod";
import { createProposal, updateProposal, updateProposalStatus } from "@/lib/proposals/mutations";
import { listProposalsByLead, type ProposalWithItems } from "@/lib/proposals/queries";
import { listServiceTypes, type ServiceType } from "@/lib/clients/queries";
import { AppError } from "@/lib/errors";

export interface ProposalActionResult {
  status: "success" | "error";
  message?: string;
}

function friendlyMessage(error: AppError): string {
  if (error.code === "VALIDATION_ERROR" || error.code === "NOT_FOUND") {
    return error.message;
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export interface ListProposalsResult extends ProposalActionResult {
  proposals?: ProposalWithItems[];
}

export async function listProposalsByLeadAction(leadId: string): Promise<ListProposalsResult> {
  try {
    const proposals = await listProposalsByLead(leadId);
    return { status: "success", proposals };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("listProposalsByLeadAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar as propostas." };
  }
}

export interface ListServiceTypesResult extends ProposalActionResult {
  serviceTypes?: ServiceType[];
}

export async function listServiceTypesForProposalAction(): Promise<ListServiceTypesResult> {
  try {
    const serviceTypes = await listServiceTypes();
    return { status: "success", serviceTypes };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("listServiceTypesForProposalAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os serviços." };
  }
}

export async function createProposalAction(input: unknown): Promise<ProposalActionResult> {
  try {
    await createProposal(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("createProposalAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível criar a proposta." };
  }
}

export async function updateProposalAction(input: unknown): Promise<ProposalActionResult> {
  try {
    await updateProposal(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("updateProposalAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar a proposta." };
  }
}

export async function updateProposalStatusAction(input: unknown): Promise<ProposalActionResult> {
  try {
    await updateProposalStatus(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("updateProposalStatusAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar a proposta." };
  }
}
