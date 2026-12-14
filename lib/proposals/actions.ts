"use server";

import { requirePermission } from "@/lib/auth/require-permission";
import { z } from "zod";
import {
  createProposal,
  updateProposal,
  updateProposalStatus,
  deleteProposal,
} from "@/lib/proposals/mutations";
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
    await requirePermission("crm");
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
    await requirePermission("crm");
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
    await requirePermission("crm");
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
    await requirePermission("crm");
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
    await requirePermission("crm");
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

// Exclusão definitiva, só para propostas em DRAFT (policy
// proposals_delete_draft_own_org, migration 20261209140000) — proposta
// já enviada/aceita/rejeitada é histórico comercial e nunca é apagada.
export async function deleteProposalAction(proposalId: string): Promise<ProposalActionResult> {
  try {
    await requirePermission("crm");
    await deleteProposal(proposalId);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: friendlyMessage(error) };
    }
    console.error("deleteProposalAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível excluir a proposta." };
  }
}
