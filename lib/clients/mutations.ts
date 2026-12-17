import { assertNotTestData } from "@/lib/env/test-data-guard";
import { z } from "zod";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError } from "@/lib/errors";
import {
  createClientSchema,
  updateClientSchema,
  createClientServiceSchema,
} from "@/lib/clients/schemas";
import {
  normalizeEmail,
  normalizeInstagram,
  normalizeWebsite,
  normalizeWhatsapp,
} from "@/lib/leads/normalize";
import type { Client, ClientService, ServiceType } from "@/lib/clients/queries";
import { listFinancialCategories } from "@/lib/finance/queries";
import type { TablesUpdate } from "@/types/database";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseClient>>;

async function assertServiceTypeUsable(
  supabase: SupabaseServerClient,
  organizationId: string,
  serviceTypeId: string,
) {
  const { data, error } = await supabase
    .from("service_types")
    .select("id, active")
    .eq("id", serviceTypeId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao validar tipo de serviço.",
      error,
    );
  }
  if (!data) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Tipo de serviço inválido para esta organização.",
    );
  }
  if (!data.active) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Este tipo de serviço está inativo e não pode ser usado em um novo contrato.",
    );
  }
}

// INSERT direto (não RPC): diferente de createLead, não há bootstrap
// transacional adicional a fazer (sem pipeline/stage equivalente) — mesmo
// padrão simples de lead_sources (docs/DECISIONS.md).
export async function createClient(input: unknown): Promise<Client> {
  const parsed = createClientSchema.parse(input);
  assertNotTestData("O cliente", [parsed.tradeName, parsed.legalName]);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const payload = {
    organization_id: organizationId,
    trade_name: parsed.tradeName,
    legal_name: parsed.legalName ?? null,
    tax_id: parsed.taxId ?? null,
    segment: parsed.segment ?? null,
    address: parsed.address ?? null,
    whatsapp: parsed.whatsapp ? normalizeWhatsapp(parsed.whatsapp) : null,
    email: parsed.email ? normalizeEmail(parsed.email) : null,
    instagram: parsed.instagram ? normalizeInstagram(parsed.instagram) : null,
    website: parsed.website ? normalizeWebsite(parsed.website) : null,
    status: parsed.status ?? "ACTIVE",
    relationship_started_at: parsed.relationshipStartedAt ?? null,
    drive_links: parsed.driveLinks ?? [],
    briefing: parsed.briefing ?? null,
    notes: parsed.notes ?? null,
  };

  const { data, error } = await supabase
    .from("clients")
    .insert(payload)
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar cliente.", error);
  }
  return data;
}

export async function updateClient(
  clientId: string,
  input: unknown,
): Promise<Client> {
  const parsed = updateClientSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data: existing, error: existingError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (existingError) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar cliente.",
      existingError,
    );
  }
  if (!existing) {
    throw new AppError("NOT_FOUND", "Cliente não encontrado.");
  }

  const payload: TablesUpdate<"clients"> = {};
  if (parsed.tradeName !== undefined) payload.trade_name = parsed.tradeName;
  if (parsed.legalName !== undefined) payload.legal_name = parsed.legalName;
  if (parsed.taxId !== undefined) payload.tax_id = parsed.taxId;
  if (parsed.segment !== undefined) payload.segment = parsed.segment;
  if (parsed.address !== undefined) payload.address = parsed.address;
  if (parsed.whatsapp !== undefined)
    payload.whatsapp = parsed.whatsapp ? normalizeWhatsapp(parsed.whatsapp) : null;
  if (parsed.email !== undefined)
    payload.email = parsed.email ? normalizeEmail(parsed.email) : null;
  if (parsed.instagram !== undefined)
    payload.instagram = parsed.instagram
      ? normalizeInstagram(parsed.instagram)
      : null;
  if (parsed.website !== undefined)
    payload.website = parsed.website ? normalizeWebsite(parsed.website) : null;
  if (parsed.status !== undefined) payload.status = parsed.status;
  if (parsed.relationshipStartedAt !== undefined)
    payload.relationship_started_at = parsed.relationshipStartedAt;
  if (parsed.driveLinks !== undefined) payload.drive_links = parsed.driveLinks;
  if (parsed.briefing !== undefined) payload.briefing = parsed.briefing;
  if (parsed.notes !== undefined) payload.notes = parsed.notes;

  const { data, error } = await supabase
    .from("clients")
    .update(payload)
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar cliente.", error);
  }
  if (!data) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao salvar cliente: nenhuma linha foi atualizada.",
    );
  }
  return data;
}

// clientId entra separado do schema (bind na chamada), nunca no corpo que o
// client controla — mesmo padrão de updateLeadAction.
export async function createClientService(
  clientId: string,
  input: unknown,
): Promise<ClientService> {
  const parsed = createClientServiceSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (clientError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar cliente.", clientError);
  }
  if (!client) {
    throw new AppError("NOT_FOUND", "Cliente não encontrado.");
  }

  await assertServiceTypeUsable(supabase, organizationId, parsed.serviceTypeId);

  const payload = {
    organization_id: organizationId,
    client_id: clientId,
    service_type_id: parsed.serviceTypeId,
    contracting_model: parsed.contractingModel ?? null,
    billing_type: parsed.billingType,
    amount: parsed.amount,
    recurrence: parsed.recurrence ?? null,
    due_day: parsed.dueDay ?? null,
    starts_at: parsed.startsAt ?? null,
    ends_at: parsed.endsAt ?? null,
  };

  const { data, error } = await supabase
    .from("client_services")
    .insert(payload)
    .select("*")
    .single();

  if (error) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao salvar serviço contratado.",
      error,
    );
  }
  return data;
}

// Categoria financeira padrão do serviço (docs/DECISIONS.md #43) — nunca
// inferida pelo nome, só atribuída explicitamente aqui. Alterar a
// categoria padrão não afeta lançamentos já gerados (snapshot em
// receivable_category_splits), só a próxima geração de cobranças.
export async function setServiceTypeDefaultCategory(
  serviceTypeId: string,
  categoryId: string | null,
): Promise<ServiceType> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  if (categoryId) {
    const categories = await listFinancialCategories({ kind: "REVENUE" });
    if (!categories.some((c) => c.id === categoryId)) {
      throw new AppError("NOT_FOUND", "Categoria financeira de receita não encontrada.");
    }
  }

  const { data, error } = await supabase
    .from("service_types")
    .update({ default_financial_category_id: categoryId })
    .eq("id", serviceTypeId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao definir categoria padrão do serviço.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Tipo de serviço não encontrado.");
  }
  return data;
}

const endServiceSchema = z.object({ serviceId: z.string().uuid(), effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().max(500).optional().nullable() }).strict();
const changeAmountSchema = z.object({ serviceId: z.string().uuid(), newAmount: z.number().min(0).max(99_999_999), effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().max(500).optional().nullable() }).strict();

interface ServiceRpc { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }> }
const SERVICE_ERRORS: Record<string, string> = {
  QARVON_NOT_FOUND: "Serviço não encontrado.",
  QARVON_ALREADY_ENDED: "Este serviço já está encerrado nessa data.",
  QARVON_INVALID_DATE: "A data de vigência precisa ser posterior ao início do serviço.",
  QARVON_INVALID_AMOUNT: "Valor inválido.",
  QARVON_NO_CHANGE: "O novo valor é igual ao atual.",
};
function serviceRpcError(error: { message?: string }): AppError {
  const code = Object.keys(SERVICE_ERRORS).find((c) => error.message?.includes(c));
  return new AppError(code ? "VALIDATION_ERROR" : "DATABASE_ERROR", code ? SERVICE_ERRORS[code] : "Falha ao alterar o serviço (a migration 20270106100000 foi aplicada?).", error);
}

// Encerrar serviço: grava a data de término e o evento; nunca apaga nem altera valores históricos.
export async function endClientService(input: unknown): Promise<void> {
  const parsed = endServiceSchema.parse(input);
  const supabase = (await createSupabaseClient()) as unknown as ServiceRpc;
  const { error } = await supabase.rpc("end_client_service", { p_service_id: parsed.serviceId, p_effective: parsed.effectiveOn, p_reason: parsed.reason ?? null });
  if (error) throw serviceRpcError(error);
}

// Alterar valor negociado: encerra a linha atual no dia anterior e cria nova linha a partir da vigência.
export async function changeClientServiceAmount(input: unknown): Promise<void> {
  const parsed = changeAmountSchema.parse(input);
  const supabase = (await createSupabaseClient()) as unknown as ServiceRpc;
  const { error } = await supabase.rpc("change_client_service_amount", { p_service_id: parsed.serviceId, p_new_amount: parsed.newAmount, p_effective: parsed.effectiveOn, p_reason: parsed.reason ?? null });
  if (error) throw serviceRpcError(error);
}

const serviceTypePricingSchema = z.object({
  serviceTypeId: z.string().uuid(),
  defaultPrice: z.number().min(0).max(99_999_999).nullable(),
  billingType: z.enum(["RECURRING", "ONE_TIME"]),
  description: z.string().trim().max(500).nullable(),
}).strict();

// Preço padrão do catálogo = referência inicial. NUNCA altera contratos/serviços
// já contratados (client_services guarda o valor negociado).
export async function setServiceTypePricing(input: unknown): Promise<ServiceType> {
  const parsed = serviceTypePricingSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("service_types")
    .update({ default_price: parsed.defaultPrice, billing_type: parsed.billingType, description: parsed.description || null })
    .eq("id", parsed.serviceTypeId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao salvar o catálogo (a migration 20270102100000 foi aplicada?).", error);
  return data;
}

const setClientInternalSchema = z.object({ clientId: z.string().uuid(), isInternal: z.boolean() }).strict();

// B21 — a regra (só ADMIN, sem histórico comercial, auditoria) vive no banco.
export async function setClientInternal(input: unknown): Promise<void> {
  const { clientId, isInternal } = setClientInternalSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const { error } = await supabase
    .from("clients")
    .update({ is_internal: isInternal })
    .eq("id", clientId)
    .eq("organization_id", organizationId);
  if (error) throw mapQarvonError(error, "Não foi possível alterar a classificação da conta.");
}
