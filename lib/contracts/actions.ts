"use server";

import { registerContractAmendment } from "@/lib/contracts/amendments";
import { requirePermission } from "@/lib/auth/require-permission";
import { z } from "zod";
import {
  createContract,
  updateContract,
  updateContractStatus,
  generateContractVersion,
  terminateContract,
  recordContractSignature,
  renewContract,
  deleteContract,
  createContractTemplate,
  updateContractTemplate,
  duplicateContractTemplate,
  saveTemplateSections,
} from "@/lib/contracts/mutations";
import {
  listContracts,
  getContractById,
  listContractTemplates,
  getContractTemplateWithSections,
  listContractVersions,
  listContractStatusHistory,
  listContractTemplateVersions,
  listContractsByClient,
  listContractsNeedingAttention,
  type ContractWithClient,
  type ContractTemplate,
  type ContractTemplateWithSections,
  type ContractVersion,
  type ContractStatusHistoryEntry,
  type ContractTemplateVersionEntry,
  type Contract,
  type ContractAttentionItem,
} from "@/lib/contracts/queries";
import { AppError } from "@/lib/errors";
import { listClients, listClientServices, type Client, type ClientService } from "@/lib/clients/queries";
import {
  renderContractSections,
  findUnknownPlaceholders,
  KNOWN_PLACEHOLDER_KEYS,
  type RenderedSection,
} from "@/lib/contracts/render";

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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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
    await requirePermission("contracts.manage");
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

export interface MutateContractResult extends ContractActionResult {
  contract?: Contract;
}

export async function terminateContractAction(input: unknown): Promise<MutateContractResult> {
  try {
    await requirePermission("contracts.manage");
    const contract = await terminateContract(input);
    return { status: "success", contract };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("terminateContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível encerrar o contrato." };
  }
}

// Exclusão definitiva, só para contratos em DRAFT (policy
// contracts_delete_draft_own_org, migration 20261209140000) — contrato
// já formalizado/ativo/encerrado continua imutável; usar
// terminateContractAction para encerrar/rescindir em vez de excluir.
export async function deleteContractAction(contractId: string): Promise<ContractActionResult> {
  try {
    await requirePermission("contracts.manage");
    await deleteContract(contractId);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("deleteContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível excluir o contrato." };
  }
}

export async function recordContractSignatureAction(input: unknown): Promise<MutateContractResult> {
  try {
    await requirePermission("contracts.manage");
    const contract = await recordContractSignature(input);
    return { status: "success", contract };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("recordContractSignatureAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível registrar a assinatura." };
  }
}

export interface RenewContractResult extends ContractActionResult {
  contractId?: string;
}

export async function renewContractAction(input: unknown): Promise<RenewContractResult> {
  try {
    await requirePermission("contracts.manage");
    const contract = await renewContract(input);
    return { status: "success", contractId: contract.id };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("renewContractAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível renovar o contrato." };
  }
}

export interface ListContractStatusHistoryResult extends ContractActionResult {
  history?: ContractStatusHistoryEntry[];
}

export async function listContractStatusHistoryAction(
  contractId: string,
): Promise<ListContractStatusHistoryResult> {
  try {
    await requirePermission("contracts.manage");
    const history = await listContractStatusHistory(contractId);
    return { status: "success", history };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractStatusHistoryAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar o histórico do contrato." };
  }
}

export interface ListContractsByClientResult extends ContractActionResult {
  contracts?: Contract[];
}

export async function listContractsByClientAction(clientId: string): Promise<ListContractsByClientResult> {
  try {
    await requirePermission("contracts.manage");
    const contracts = await listContractsByClient(clientId);
    return { status: "success", contracts };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractsByClientAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os contratos do cliente." };
  }
}

export interface ListContractsNeedingAttentionResult extends ContractActionResult {
  contracts?: ContractAttentionItem[];
}

export async function listContractsNeedingAttentionAction(): Promise<ListContractsNeedingAttentionResult> {
  try {
    await requirePermission("contracts.manage");
    const contracts = await listContractsNeedingAttention();
    return { status: "success", contracts };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractsNeedingAttentionAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os alertas de contrato." };
  }
}

// --- Modelos de contrato (CRUD, duplicar, arquivar, editor de cláusulas) ---

export interface MutateContractTemplateResult extends ContractActionResult {
  template?: ContractTemplate;
}

export async function createContractTemplateAction(input: unknown): Promise<MutateContractTemplateResult> {
  try {
    await requirePermission("contracts.manage");
    const template = await createContractTemplate(input);
    return { status: "success", template };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("createContractTemplateAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível criar o modelo." };
  }
}

export async function updateContractTemplateAction(input: unknown): Promise<MutateContractTemplateResult> {
  try {
    await requirePermission("contracts.manage");
    const template = await updateContractTemplate(input);
    return { status: "success", template };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("updateContractTemplateAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar o modelo." };
  }
}

export async function duplicateContractTemplateAction(input: unknown): Promise<MutateContractTemplateResult> {
  try {
    await requirePermission("contracts.manage");
    const template = await duplicateContractTemplate(input);
    return { status: "success", template };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("duplicateContractTemplateAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível duplicar o modelo." };
  }
}

export interface GetContractTemplateResult extends ContractActionResult {
  template?: ContractTemplateWithSections;
}

export async function getContractTemplateAction(templateId: string): Promise<GetContractTemplateResult> {
  try {
    await requirePermission("contracts.manage");
    const template = await getContractTemplateWithSections(templateId);
    return { status: "success", template };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("getContractTemplateAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar o modelo." };
  }
}

export interface ListAllContractTemplatesResult extends ContractActionResult {
  templates?: ContractTemplate[];
}

// Diferente de listContractTemplatesAction (só ativos, para o select do
// formulário de contrato): aqui lista todos, inclusive arquivados, para
// a tela de gestão de modelos.
export async function listAllContractTemplatesAction(): Promise<ListAllContractTemplatesResult> {
  try {
    await requirePermission("contracts.manage");
    const templates = await listContractTemplates();
    return { status: "success", templates };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listAllContractTemplatesAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os modelos." };
  }
}

export interface SaveTemplateSectionsResult extends ContractActionResult {
  template?: ContractTemplateWithSections;
}

export async function saveTemplateSectionsAction(input: unknown): Promise<SaveTemplateSectionsResult> {
  try {
    await requirePermission("contracts.manage");
    const parsedInput = input as { templateId: string };
    await saveTemplateSections(input);
    const template = await getContractTemplateWithSections(parsedInput.templateId);
    return { status: "success", template };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("saveTemplateSectionsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível salvar as cláusulas do modelo." };
  }
}

export interface PreviewTemplateResult extends ContractActionResult {
  rendered?: RenderedSection[];
  unknownPlaceholders?: string[];
}

// Pré-visualização do documento com dados fictícios (identificáveis como
// tal, nunca dados reais) — não exige contrato nem salva nada, serve
// para o usuário conferir o texto final antes de usar o modelo. Também
// aponta placeholders desconhecidos, para o usuário corrigir o modelo
// antes de gerar uma minuta de verdade (lib/contracts/mutations.ts:
// generateContractVersion bloqueia a geração se algum sobrar).
export async function previewContractTemplateAction(input: {
  sections: Array<{ heading: string; body: string }>;
}): Promise<PreviewTemplateResult> {
  try {
    await requirePermission("contracts.manage");
    const unknownPlaceholders = [
      ...new Set(input.sections.flatMap((s) => findUnknownPlaceholders(s.body))),
    ];

    const sampleContract = {
      id: "amostra",
      organization_id: "amostra",
      client_id: "amostra",
      proposal_id: null,
      template_id: "amostra",
      title: "Contrato de exemplo (dados fictícios)",
      status: "DRAFT" as const,
      billing_type: "RECURRING" as const,
      monthly_value: "2500.00",
      total_value: null,
      billing_day: 10,
      payment_method: "PIX",
      starts_at: "2026-01-01",
      ends_at: "2026-07-01",
      term_months: 6,
      auto_renew: true,
      renewal_notice_days: 30,
      termination_notice_days: 15,
      termination_fee_percent: "20",
      signed_file_url: null,
      signed_at: null,
      terminated_reason: null,
      renewed_from_contract_id: null,
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const sampleClient = {
      trade_name: "Empresa Exemplo Fictícia LTDA",
      legal_name: "Empresa Exemplo Fictícia LTDA",
      tax_id: "00.000.000/0001-00",
    };
    const sampleOrganization = {
      name: "Organização de exemplo (fictícia)",
      legal_name: "Organização de Exemplo Fictícia LTDA",
      tax_id: "00.000.000/0002-00",
    };

    const rendered = renderContractSections(input.sections, sampleContract, sampleClient, sampleOrganization);
    return { status: "success", rendered, unknownPlaceholders };
  } catch (error) {
    console.error("previewContractTemplateAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível gerar a pré-visualização." };
  }
}

export async function listKnownPlaceholdersAction(): Promise<readonly string[]> {
  return KNOWN_PLACEHOLDER_KEYS;
}

export interface ListContractTemplateVersionsResult extends ContractActionResult {
  versions?: ContractTemplateVersionEntry[];
}

export async function listContractTemplateVersionsAction(
  templateId: string,
): Promise<ListContractTemplateVersionsResult> {
  try {
    await requirePermission("contracts.manage");
    const versions = await listContractTemplateVersions(templateId);
    return { status: "success", versions };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listContractTemplateVersionsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar as versões anteriores do modelo." };
  }
}

export async function registerContractAmendmentAction(input: unknown): Promise<{ status: "success" | "error"; message?: string }> {
  try {
    await requirePermission("contracts.manage");
    await registerContractAmendment(input);
    return { status: "success" };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof Error && "code" in error) return { status: "error", message: error.message };
    return { status: "error", message: "Não foi possível registrar o aditivo." };
  }
}
