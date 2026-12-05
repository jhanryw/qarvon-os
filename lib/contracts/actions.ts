"use server";

import { z } from "zod";
import {
  createContract,
  updateContract,
  updateContractStatus,
  generateContractVersion,
} from "@/lib/contracts/mutations";
import {
  listContracts,
  getContractById,
  listContractTemplates,
  listContractVersions,
  type ContractWithClient,
  type ContractTemplate,
  type ContractVersion,
} from "@/lib/contracts/queries";
import { AppError } from "@/lib/errors";
import { listClients, listClientServices, type Client, type ClientService } from "@/lib/clients/queries";

export interface ContractActionResult {
  status: "success" | "error";
  message?: string;
}

function friendlyMessage(error: AppError): string {
  if (error.code === "VALIDATION_ERROR" || error.code === "NOT_FOUND") {
    return error.message;
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export interface ListContractsResult extends ContractActionResult {
  contracts?: ContractWithClient[];
}

export async function listContractsAction(): Promise<ListContractsResult> {
  try {
    const contracts = await listContracts();
    return { status: "success", contracts };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os contratos." };
  }
}

export interface GetContractResult extends ContractActionResult {
  contract?: ContractWithClient;
}

export async function getContractAction(contractId: string): Promise<GetContractResult> {
  try {
    const contract = await getContractById(contractId);
    return { status: "success", contract };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("getContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar o contrato." };
  }
}

export interface ListContractTemplatesResult extends ContractActionResult {
  templates?: ContractTemplate[];
}

export async function listContractTemplatesAction(): Promise<ListContractTemplatesResult> {
  try {
    const templates = await listContractTemplates({ activeOnly: true });
    return { status: "success", templates };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractTemplatesAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os modelos de contrato." };
  }
}

export interface ListContractVersionsResult extends ContractActionResult {
  versions?: ContractVersion[];
}

export async function listContractVersionsAction(contractId: string): Promise<ListContractVersionsResult> {
  try {
    const versions = await listContractVersions(contractId);
    return { status: "success", versions };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractVersionsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar as versões do contrato." };
  }
}

export interface CreateOrUpdateContractResult extends ContractActionResult {
  contractId?: string;
}

export async function createContractAction(input: unknown): Promise<CreateOrUpdateContractResult> {
  try {
    const contract = await createContract(input);
    return { status: "success", contractId: contract.id };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("createContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível criar o contrato." };
  }
}

export async function updateContractAction(input: unknown): Promise<CreateOrUpdateContractResult> {
  try {
    const contract = await updateContract(input);
    return { status: "success", contractId: contract.id };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("updateContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar o contrato." };
  }
}

export async function updateContractStatusAction(input: unknown): Promise<ContractActionResult> {
  try {
    await updateContractStatus(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("updateContractStatusAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar o status do contrato." };
  }
}

export interface ListClientsForContractResult extends ContractActionResult {
  clients?: Client[];
}

// Lista enxuta para o select de cliente no formulário de contrato — não
// reaproveita a paginação de /clientes (filtro/busca) porque aqui o
// objetivo é só escolher o cliente, não navegar a lista completa.
export async function listClientsForContractAction(): Promise<ListClientsForContractResult> {
  try {
    const result = await listClients({ pageSize: 100 });
    return { status: "success", clients: result.clients };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listClientsForContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os clientes." };
  }
}

export interface ListClientServicesForContractResult extends ContractActionResult {
  clientServices?: ClientService[];
}

export async function listClientServicesForContractAction(
  clientId: string,
): Promise<ListClientServicesForContractResult> {
  try {
    const clientServices = await listClientServices(clientId);
    return { status: "success", clientServices };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listClientServicesForContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os serviços do cliente." };
  }
}

export interface GenerateContractVersionResult extends ContractActionResult {
  versionNumber?: number;
}

export async function generateContractVersionAction(
  input: unknown,
): Promise<GenerateContractVersionResult> {
  try {
    const result = await generateContractVersion(input);
    return { status: "success", versionNumber: result.versionNumber };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("generateContractVersionAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível gerar a minuta." };
  }
}
