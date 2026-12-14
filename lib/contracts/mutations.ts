import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import {
  createContractSchema,
  updateContractSchema,
  updateContractStatusSchema,
  generateContractVersionSchema,
  terminateContractSchema,
  recordContractSignatureSchema,
  renewContractSchema,
  createContractTemplateSchema,
  updateContractTemplateSchema,
  duplicateContractTemplateSchema,
  saveTemplateSectionsSchema,
} from "@/lib/contracts/schemas";
import { getContractTemplateWithSections } from "@/lib/contracts/queries";
import { renderContractSections, findUnresolvedPlaceholders } from "@/lib/contracts/render";
import type {
  Contract,
  ContractStatus,
  ContractTemplate,
  ContractTemplateSection,
} from "@/lib/contracts/queries";

interface RenewalLookupClient {
  from(table: "contracts"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          neq(column: string, value: string): Promise<{
            data: Array<{ id: string }> | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
}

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
    insert(
      payload: Array<{
        organization_id: string;
        contract_id: string;
        client_service_id: string;
        allocated_amount?: number;
      }>,
    ): Promise<{
      error: { message: string } | null;
    }>;
    delete(): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
  from(table: "contract_status_history"): {
    insert(payload: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
  };
  from(table: "contract_templates"): {
    insert(payload: Record<string, unknown>): {
      select(columns: string): {
        single(): Promise<{ data: ContractTemplate | null; error: { message: string } | null }>;
      };
    };
    update(payload: Record<string, unknown>): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          select(columns: string): {
            single(): Promise<{ data: ContractTemplate | null; error: { message: string } | null }>;
          };
        };
      };
    };
  };
  from(table: "contract_template_sections"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: ContractTemplateSection[] | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
    insert(payload: Array<Record<string, unknown>>): Promise<{ error: { message: string } | null }>;
    delete(): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
  from(table: "contract_template_versions"): {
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
    insert(payload: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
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
    // Quando há um único serviço vinculado, não há ambiguidade de rateio:
    // toda a mensalidade/valor já é dele. Com mais de um, o rateio fica
    // zerado até o usuário classificar (lib/finance/allocations.ts) — não
    // inferimos uma divisão por nome de serviço.
    const singleServiceAmount =
      parsed.clientServiceIds.length === 1
        ? (parsed.billingType === "RECURRING" ? parsed.monthlyValue : parsed.totalValue) ?? 0
        : 0;
    const { error: linkError } = await supabase.from("contract_services").insert(
      parsed.clientServiceIds.map((clientServiceId) => ({
        organization_id: organizationId,
        contract_id: contract.id,
        client_service_id: clientServiceId,
        allocated_amount: singleServiceAmount,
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
    const singleServiceAmount =
      parsed.clientServiceIds.length === 1
        ? (parsed.billingType === "RECURRING" ? parsed.monthlyValue : parsed.totalValue) ?? 0
        : 0;
    const { error: linkError } = await supabase.from("contract_services").insert(
      parsed.clientServiceIds.map((clientServiceId) => ({
        organization_id: organizationId,
        contract_id: parsed.contractId,
        client_service_id: clientServiceId,
        allocated_amount: singleServiceAmount,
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
export async function updateContractStatus(input: unknown): Promise<Contract> {
  const parsed = updateContractStatusSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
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
    throw new AppError("VALIDATION_ERROR", "Só é possível ativar um contrato que está em minuta.");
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

  await recordStatusHistory(supabase, organizationId, parsed.contractId, existing.status, parsed.status, null, profile.id);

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
  const { organizationId, profile, organization } = await getTenantContext();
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
  const rendered = renderContractSections(template.sections, contract, client, organization);

  // Nenhum {{...}} pode sobrar no texto final — sobrar é placeholder
  // desconhecido no modelo, nunca deve virar minuta/PDF silenciosamente
  // (CLAUDE.md §7).
  const unresolved = [...new Set(rendered.flatMap((s) => findUnresolvedPlaceholders(s.body)))];
  if (unresolved.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `O modelo tem placeholder(s) não reconhecido(s): ${unresolved.join(", ")}. Corrija o modelo antes de gerar a minuta.`,
    );
  }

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

async function recordStatusHistory(
  supabase: ContractsMutationClient,
  organizationId: string,
  contractId: string,
  fromStatus: ContractStatus,
  toStatus: ContractStatus,
  note: string | null,
  changedBy: string | null,
) {
  const { error } = await supabase.from("contract_status_history").insert({
    organization_id: organizationId,
    contract_id: contractId,
    from_status: fromStatus,
    to_status: toStatus,
    note,
    changed_by: changedBy,
  });
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar histórico do contrato.", error);
  }
}

// Encerramento/rescisão: além da transição de status (já coberta por
// updateContractStatus), guarda o motivo — histórico nunca é perdido
// (CLAUDE.md §6), diferente de updateContract (que só é permitido em
// DRAFT e não grava motivo, por não ser uma transição de status).
export async function terminateContract(input: unknown): Promise<Contract> {
  const parsed = terminateContractSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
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
  if (existing.status !== "ACTIVE") {
    throw new AppError("VALIDATION_ERROR", "Só é possível encerrar ou rescindir um contrato em vigor.");
  }

  const { data: updated, error: updateError } = await supabase
    .from("contracts")
    .update({ status: parsed.status, terminated_reason: parsed.reason ?? null })
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (updateError) {
    throw new AppError("DATABASE_ERROR", "Falha ao encerrar o contrato.", updateError);
  }
  if (!updated) {
    throw new AppError("DATABASE_ERROR", "Falha ao encerrar o contrato.");
  }

  await recordStatusHistory(
    supabase,
    organizationId,
    parsed.contractId,
    existing.status,
    parsed.status,
    parsed.reason ?? null,
    profile.id,
  );

  return updated;
}

// Exclusão definitiva, só para rascunhos (policy contracts_delete_draft_own_org,
// migration 20261209140000) — contrato já formalizado/ativo/encerrado é
// fato de negócio e nunca é apagado, só encerrado/rescindido
// (terminateContract acima). 0 linhas afetadas (sem erro) quando o
// contrato não está em DRAFT — RLS filtra silenciosamente.
export async function deleteContract(contractId: string): Promise<void> {
  const { organizationId } = await getTenantContext();
  // types/database.ts (gerado antes da criação de contracts) não lista
  // essa tabela — mesmo motivo pelo qual terminateContract acima usa
  // ContractsMutationClient em vez do client tipado real. Cast mínimo
  // só para o delete.
  const supabase = (await createSupabaseClient()) as unknown as {
    from(table: "contracts"): {
      delete(): {
        eq(column: string, value: string): {
          eq(column: string, value: string): {
            select(columns: string): Promise<{
              data: Array<{ id: string }> | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
    };
  };

  const { data, error } = await supabase
    .from("contracts")
    .delete()
    .eq("id", contractId)
    .eq("organization_id", organizationId)
    .select("id");

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao excluir contrato.", error);
  }
  if (!data || data.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Só é possível excluir contratos em rascunho (DRAFT).",
    );
  }
}

// Referência da assinatura (link do documento assinado — Google Drive —
// e data). Não armazena o arquivo em si no Supabase (CLAUDE.md §13/
// docs/ARCHITECTURE.md §18.1, mesmo padrão de clients.drive_links):
// Autentique/assinatura continua manual/externa.
export async function recordContractSignature(input: unknown): Promise<Contract> {
  const parsed = recordContractSignatureSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: updated, error } = await supabase
    .from("contracts")
    .update({ signed_file_url: parsed.signedFileUrl, signed_at: parsed.signedAt })
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar a assinatura do contrato.", error);
  }
  if (!updated) {
    throw new AppError("NOT_FOUND", "Contrato não encontrado.");
  }
  return updated;
}

// Renovação = novo contrato DRAFT vinculado ao anterior
// (renewed_from_contract_id), não uma edição do contrato ativo — o
// contrato original nunca é alterado (histórico/vigência original
// preservados, CLAUDE.md §6). O usuário ajusta datas/valores da minuta
// antes de ativar, igual a qualquer contrato novo.
export async function renewContract(input: unknown): Promise<Contract> {
  const parsed = renewContractSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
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
  if (existing.status !== "ACTIVE") {
    throw new AppError("VALIDATION_ERROR", "Só é possível renovar um contrato em vigor.");
  }

  // B22: uma renovação viva por contrato.
  const { data: previousRenewals, error: previousError } = await (supabase as unknown as RenewalLookupClient)
    .from("contracts")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("renewed_from_contract_id", existing.id)
    .neq("status", "TERMINATED");
  if (previousError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar renovações do contrato.", previousError);
  }
  if (previousRenewals?.length) {
    throw new AppError("VALIDATION_ERROR", "Este contrato já possui uma renovação.");
  }

  const { data: renewal, error: insertError } = await supabase
    .from("contracts")
    .insert({
      organization_id: organizationId,
      client_id: existing.client_id,
      proposal_id: existing.proposal_id,
      template_id: existing.template_id,
      title: `${existing.title} (renovação)`,
      status: "DRAFT",
      billing_type: existing.billing_type,
      monthly_value: existing.monthly_value,
      total_value: existing.total_value,
      billing_day: existing.billing_day,
      payment_method: existing.payment_method,
      starts_at: existing.ends_at,
      ends_at: null,
      term_months: existing.term_months,
      auto_renew: existing.auto_renew,
      renewal_notice_days: existing.renewal_notice_days,
      termination_notice_days: existing.termination_notice_days,
      termination_fee_percent: existing.termination_fee_percent,
      renewed_from_contract_id: existing.id,
      created_by: profile.id,
    })
    .select("*")
    .single();
  if (insertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar a renovação do contrato.", insertError);
  }
  if (!renewal) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar a renovação do contrato.");
  }
  return renewal;
}

export async function createContractTemplate(input: unknown): Promise<ContractTemplate> {
  const parsed = createContractTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: template, error } = await supabase
    .from("contract_templates")
    .insert({
      organization_id: organizationId,
      name: parsed.name,
      description: parsed.description ?? null,
      active: true,
    })
    .select("*")
    .single();
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar modelo de contrato.", error);
  }
  if (!template) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar modelo de contrato.");
  }
  return template;
}

export async function updateContractTemplate(input: unknown): Promise<ContractTemplate> {
  const parsed = updateContractTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const { data: updated, error } = await supabase
    .from("contract_templates")
    .update({ name: parsed.name, description: parsed.description ?? null, active: parsed.active })
    .eq("id", parsed.templateId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar modelo de contrato.", error);
  }
  if (!updated) {
    throw new AppError("NOT_FOUND", "Modelo de contrato não encontrado.");
  }
  return updated;
}

// Duplicar copia nome+descrição+cláusulas para um modelo novo e
// independente — editar a cópia nunca afeta o original (nem contratos
// que já referenciam o original pelo template_id).
export async function duplicateContractTemplate(input: unknown): Promise<ContractTemplate> {
  const parsed = duplicateContractTemplateSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const source = await getContractTemplateWithSections(parsed.templateId);

  const { data: copy, error: copyError } = await supabase
    .from("contract_templates")
    .insert({
      organization_id: organizationId,
      name: parsed.newName,
      description: source.description,
      active: true,
    })
    .select("*")
    .single();
  if (copyError) {
    throw new AppError("DATABASE_ERROR", "Falha ao duplicar modelo de contrato.", copyError);
  }
  if (!copy) {
    throw new AppError("DATABASE_ERROR", "Falha ao duplicar modelo de contrato.");
  }

  if (source.sections.length > 0) {
    const { error: sectionsError } = await supabase.from("contract_template_sections").insert(
      source.sections.map((section) => ({
        organization_id: organizationId,
        template_id: copy.id,
        position: section.position,
        heading: section.heading,
        body: section.body,
      })),
    );
    if (sectionsError) {
      throw new AppError("DATABASE_ERROR", "Modelo duplicado, mas falhou ao copiar as cláusulas.", sectionsError);
    }
  }

  return copy;
}

// Substitui todas as cláusulas do modelo (delete + insert, mesmo
// raciocínio de updateProposal) — mas antes de substituir, guarda um
// snapshot imutável do conjunto anterior em contract_template_versions,
// preservando a redação anterior para auditoria. Nunca afeta
// contract_versions já geradas (são independentes, lib/contracts/
// mutations.ts:generateContractVersion só lê o modelo no momento da
// geração).
export async function saveTemplateSections(
  input: unknown,
): Promise<ContractTemplateSection[]> {
  const parsed = saveTemplateSectionsSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsMutationClient;

  const current = await getContractTemplateWithSections(parsed.templateId);

  if (current.sections.length > 0) {
    const { data: lastVersions, error: lastVersionsError } = await supabase
      .from("contract_template_versions")
      .select("version_number")
      .eq("organization_id", organizationId)
      .eq("template_id", parsed.templateId)
      .order("version_number", { ascending: false });
    if (lastVersionsError) {
      throw new AppError("DATABASE_ERROR", "Falha ao consultar versões anteriores do modelo.", lastVersionsError);
    }
    const nextVersionNumber = (lastVersions?.[0]?.version_number ?? 0) + 1;

    const { error: snapshotError } = await supabase.from("contract_template_versions").insert({
      organization_id: organizationId,
      template_id: parsed.templateId,
      version_number: nextVersionNumber,
      sections_snapshot: current.sections.map((s) => ({ position: s.position, heading: s.heading, body: s.body })),
      created_by: profile.id,
    });
    if (snapshotError) {
      throw new AppError("DATABASE_ERROR", "Falha ao salvar o snapshot do modelo.", snapshotError);
    }
  }

  const { error: deleteError } = await supabase
    .from("contract_template_sections")
    .delete()
    .eq("template_id", parsed.templateId)
    .eq("organization_id", organizationId);
  if (deleteError) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar as cláusulas do modelo.", deleteError);
  }

  const { error: insertError } = await supabase.from("contract_template_sections").insert(
    parsed.sections.map((section) => ({
      organization_id: organizationId,
      template_id: parsed.templateId,
      position: section.position,
      heading: section.heading,
      body: section.body,
    })),
  );
  if (insertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar as novas cláusulas do modelo.", insertError);
  }

  const { sections } = await getContractTemplateWithSections(parsed.templateId);
  return sections;
}
