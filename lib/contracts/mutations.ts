import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import {
  createContractSchema,
  updateContractSchema,
  updateContractStatusSchema,
  generateContractVersionSchema,
} from "@/lib/contracts/schemas";
import { getContractTemplateWithSections } from "@/lib/contracts/queries";
import { renderContractSections } from "@/lib/contracts/render";
import type { Contract, ContractStatus } from "@/lib/contracts/queries";

interface ContractsMutationClient {
  from(table: "clients"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{
            data: { id: string; trade_name: string; legal_name: string | null; tax_id: string | null } | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
  from(table: "client_services"): {
    select(columns: string): {
      eq(column: string, value: string): {
        in(column: string, values: string[]): Promise<{
          data: Array<{ id: string }> | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
  from(table: "contracts"): {
    insert(payload: Record<string, unknown>): {
      select(columns: string): { single(): Promise<{ data: Contract | null; error: { message: string } | null }> };
    };
    update(payload: Record<string, unknown>): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          select(columns: string): { single(): Promise<{ data: Contract | null; error: { message: string } | null }> };
        };
      };
    };
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{ data: Contract | null; error: { message: string } | null }>;
        };
      };
    };
  };
  from(table: "contract_services"): {
    insert(payload: Array<{ organization_id: string; contract_id: string; client_service_id: string }>): Promise<{
      error: { message: string } | null;
    }>;
    delete(): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
  from(table: "contract_versions"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: Array<{ version_number: number }> | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
    insert(payload: Record<string, unknown>): {
      select(columns: string): {
        single(): Promise<{
          data: { id: string; version_number: number; rendered_content: string } | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

async function assertClientAndServices(
  supabase: ContractsMutationClient,
  organizationId: string,
  clientId: string,
  clientServiceIds: string[],
) {
  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id, trade_name, legal_name, tax_id")
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (clientError) {
    throw new AppError("DATABASE_ERROR", "Falha ao validar o cliente.", clientError);
  }
  if (!client) {
    throw new AppError("NOT_FOUND", "Cliente não encontrado.");
  }

  if (clientServiceIds.length > 0) {
    const { data: validServices, error: servicesError } = await supabase
      .from("client_services")
      .select("id")
      .eq("organization_id", organizationId)
      .in("id", clientServiceIds);
    if (servicesError) {
      throw new AppError("DATABASE_ERROR", "Falha ao validar os serviços do cliente.", servicesError);
    }
    if ((validServices ?? []).length !== clientServiceIds.length) {
      throw new AppError("VALIDATION_ERROR", "Um ou mais serviços selecionados são inválidos.");
    }
  }

  return client;
}

// DRAFT é sempre o estado inicial (mesmo raciocínio de proposals): o
// contrato só entra em vigor (ACTIVE) por uma transição explícita, nunca
// já criado como ativo.
export async function createContract(input: unknown): Promise<Contract> {
  const parsed = createContractSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  await assertClientAndServices(supabase, organizationId, parsed.clientId, parsed.clientServiceIds);

  const { data: contract, error } = await supabase
    .from("contracts")
    .insert({
      organization_id: organizationId,
      client_id: parsed.clientId,
      proposal_id: parsed.proposalId ?? null,
      template_id: parsed.templateId ?? null,
      title: parsed.title,
      status: "DRAFT",
      billing_type: parsed.billingType,
      monthly_value: parsed.monthlyValue ?? null,
      total_value: parsed.totalValue ?? null,
      billing_day: parsed.billingDay ?? null,
      payment_method: parsed.paymentMethod ?? null,
      starts_at: parsed.startsAt ?? null,
      ends_at: parsed.endsAt ?? null,
      term_months: parsed.termMonths ?? null,
      auto_renew: parsed.autoRenew,
      renewal_notice_days: parsed.renewalNoticeDays ?? null,
      termination_notice_days: parsed.terminationNoticeDays ?? null,
      termination_fee_percent: parsed.terminationFeePercent ?? null,
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar contrato.", error);
  }
  if (!contract) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar contrato.");
  }

  if (parsed.clientServiceIds.length > 0) {
    const { error: linkError } = await supabase.from("contract_services").insert(
      parsed.clientServiceIds.map((clientServiceId) => ({
        organization_id: organizationId,
        contract_id: contract.id,
        client_service_id: clientServiceId,
      })),
    );
    if (linkError) {
      throw new AppError("DATABASE_ERROR", "Contrato criado, mas falhou ao vincular os serviços.", linkError);
    }
  }

  return contract;
}

// Editar só é permitido em DRAFT — depois de ACTIVE, o contrato preserva
// histórico (CLAUDE.md §6), mesmo raciocínio de proposals enviadas.
export async function updateContract(input: unknown): Promise<Contract> {
  const parsed = updateContractSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: existing, error: existingError } = await supabase
    .from("contracts")
    .select("*")
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (existingError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contrato.", existingError);
  }
  if (!existing) {
    throw new AppError("NOT_FOUND", "Contrato não encontrado.");
  }
  if (existing.status !== "DRAFT") {
    throw new AppError("VALIDATION_ERROR", "Só é possível editar contratos em minuta (rascunho).");
  }

  await assertClientAndServices(supabase, organizationId, parsed.clientId, parsed.clientServiceIds);

  const { error: deleteError } = await supabase
    .from("contract_services")
    .delete()
    .eq("contract_id", parsed.contractId)
    .eq("organization_id", organizationId);
  if (deleteError) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar os serviços vinculados.", deleteError);
  }

  if (parsed.clientServiceIds.length > 0) {
    const { error: linkError } = await supabase.from("contract_services").insert(
      parsed.clientServiceIds.map((clientServiceId) => ({
        organization_id: organizationId,
        contract_id: parsed.contractId,
        client_service_id: clientServiceId,
      })),
    );
    if (linkError) {
      throw new AppError("DATABASE_ERROR", "Falha ao salvar os novos serviços vinculados.", linkError);
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from("contracts")
    .update({
      client_id: parsed.clientId,
      proposal_id: parsed.proposalId ?? null,
      template_id: parsed.templateId ?? null,
      title: parsed.title,
      billing_type: parsed.billingType,
      monthly_value: parsed.monthlyValue ?? null,
      total_value: parsed.totalValue ?? null,
      billing_day: parsed.billingDay ?? null,
      payment_method: parsed.paymentMethod ?? null,
      starts_at: parsed.startsAt ?? null,
      ends_at: parsed.endsAt ?? null,
      term_months: parsed.termMonths ?? null,
      auto_renew: parsed.autoRenew,
      renewal_notice_days: parsed.renewalNoticeDays ?? null,
      termination_notice_days: parsed.terminationNoticeDays ?? null,
      termination_fee_percent: parsed.terminationFeePercent ?? null,
    })
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();

  if (updateError) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar contrato.", updateError);
  }
  if (!updated) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar contrato.");
  }
  return updated;
}

// Transições válidas: DRAFT -> ACTIVE (ativação, assinatura externa já
// feita) -> EXPIRED (fim natural do prazo) ou TERMINATED (rescisão). Nunca
// volta a DRAFT (histórico preservado).
const VALID_TRANSITIONS: Record<ContractStatus, ContractStatus[]> = {
  DRAFT: ["ACTIVE"],
  ACTIVE: ["EXPIRED", "TERMINATED"],
  EXPIRED: [],
  TERMINATED: [],
};

export async function updateContractStatus(input: unknown): Promise<Contract> {
  const parsed = updateContractStatusSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: existing, error: existingError } = await supabase
    .from("contracts")
    .select("*")
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (existingError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contrato.", existingError);
  }
  if (!existing) {
    throw new AppError("NOT_FOUND", "Contrato não encontrado.");
  }
  if (!VALID_TRANSITIONS[existing.status].includes(parsed.status)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Não é possível mudar de "${existing.status}" para "${parsed.status}".`,
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from("contracts")
    .update({ status: parsed.status })
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();

  if (updateError) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar status do contrato.", updateError);
  }
  if (!updated) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar status do contrato.");
  }
  return updated;
}

// Gera uma nova versão (snapshot) do texto da minuta a partir do modelo e
// dos dados atuais do contrato — nunca sobrescreve uma versão anterior
// (CLAUDE.md §6). Usada tanto para a exportação em PDF quanto para o
// histórico de versionamento.
export async function generateContractVersion(
  input: unknown,
): Promise<{ versionNumber: number; renderedContent: string }> {
  const parsed = generateContractVersionSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: contract, error: contractError } = await supabase
    .from("contracts")
    .select("*")
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contractError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contrato.", contractError);
  }
  if (!contract) {
    throw new AppError("NOT_FOUND", "Contrato não encontrado.");
  }
  if (!contract.template_id) {
    throw new AppError("VALIDATION_ERROR", "Este contrato não tem um modelo vinculado.");
  }

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id, trade_name, legal_name, tax_id")
    .eq("id", contract.client_id)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (clientError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar cliente do contrato.", clientError);
  }
  if (!client) {
    throw new AppError("NOT_FOUND", "Cliente do contrato não encontrado.");
  }

  const template = await getContractTemplateWithSections(contract.template_id);
  const rendered = renderContractSections(template.sections, contract, client);
  // Guardado como JSON (heading/body por cláusula), não texto já formatado:
  // o PDF (lib/contracts/pdf.tsx) precisa da estrutura por cláusula para
  // layout, e achatar aqui perderia essa informação sem ganho nenhum.
  const renderedContent = JSON.stringify(rendered);

  const { data: lastVersions, error: lastVersionsError } = await supabase
    .from("contract_versions")
    .select("version_number")
    .eq("organization_id", organizationId)
    .eq("contract_id", parsed.contractId)
    .order("version_number", { ascending: false });
  if (lastVersionsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar versões anteriores.", lastVersionsError);
  }
  const nextVersionNumber = (lastVersions?.[0]?.version_number ?? 0) + 1;

  const { data: version, error: versionError } = await supabase
    .from("contract_versions")
    .insert({
      organization_id: organizationId,
      contract_id: parsed.contractId,
      version_number: nextVersionNumber,
      rendered_content: renderedContent,
      generated_by: profile.id,
    })
    .select("*")
    .single();
  if (versionError) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar a versão da minuta.", versionError);
  }
  if (!version) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar a versão da minuta.");
  }

  return { versionNumber: version.version_number, renderedContent: version.rendered_content };
}
