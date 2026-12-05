import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import {
  createProposalSchema,
  updateProposalStatusSchema,
} from "@/lib/proposals/schemas";
import type { Proposal, ProposalStatus } from "@/lib/proposals/queries";

interface ProposalsMutationClient {
  from(table: "leads"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{ data: { id: string } | null; error: { message: string } | null }>;
        };
      };
    };
  };
  from(table: "service_types"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: boolean): {
          in(column: string, values: string[]): Promise<{
            data: Array<{ id: string }> | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
  from(table: "proposals"): {
    insert(payload: {
      organization_id: string;
      lead_id: string;
      title: string;
      note: string | null;
      total_value: number;
      created_by: string | null;
    }): { select(columns: string): { single(): Promise<{ data: Proposal | null; error: { message: string } | null }> } };
    update(payload: { status: ProposalStatus }): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          select(columns: string): { single(): Promise<{ data: Proposal | null; error: { message: string } | null }> };
        };
      };
    };
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{ data: Proposal | null; error: { message: string } | null }>;
        };
      };
    };
  };
  from(table: "proposal_items"): {
    insert(
      payload: Array<{
        organization_id: string;
        proposal_id: string;
        service_type_id: string;
        description: string | null;
        amount: number;
      }>,
    ): Promise<{ error: { message: string } | null }>;
  };
}

// Transições válidas de status (docs/specs do CRM): DRAFT é sempre o
// estado inicial (criado por createProposal); a partir daí só se avança,
// nunca se volta a DRAFT, e ACCEPTED/REJECTED são estados finais.
const VALID_TRANSITIONS: Record<ProposalStatus, ProposalStatus[]> = {
  DRAFT: ["SENT"],
  SENT: ["ACCEPTED", "REJECTED"],
  ACCEPTED: [],
  REJECTED: [],
};

// Cria a proposta e seus itens em duas escritas sequenciais (não RPC): o
// total_value é somado em JS a partir dos itens ANTES do insert da
// proposta, então mesmo se o insert dos itens falhar depois, a proposta
// nunca fica com total_value incoerente com o que foi submetido — só
// incompleta (sem itens), visível na UI porque a lista de itens fica
// vazia. Mesmo padrão de insert direto (sem transação) já usado em
// createClient/createClientService.
export async function createProposal(input: unknown): Promise<Proposal> {
  const parsed = createProposalSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ProposalsMutationClient;

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id")
    .eq("id", parsed.leadId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (leadError) {
    throw new AppError("DATABASE_ERROR", "Falha ao validar o lead.", leadError);
  }
  if (!lead) {
    throw new AppError("NOT_FOUND", "Lead não encontrado.");
  }

  const serviceTypeIds = [...new Set(parsed.items.map((item) => item.serviceTypeId))];
  const { data: validServiceTypes, error: serviceTypesError } = await supabase
    .from("service_types")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("active", true)
    .in("id", serviceTypeIds);

  if (serviceTypesError) {
    throw new AppError("DATABASE_ERROR", "Falha ao validar os serviços.", serviceTypesError);
  }
  if ((validServiceTypes ?? []).length !== serviceTypeIds.length) {
    throw new AppError("VALIDATION_ERROR", "Um ou mais serviços selecionados são inválidos.");
  }

  const totalValue = parsed.items.reduce((sum, item) => sum + item.amount, 0);

  const { data: proposal, error: proposalError } = await supabase
    .from("proposals")
    .insert({
      organization_id: organizationId,
      lead_id: parsed.leadId,
      title: parsed.title,
      note: parsed.note ?? null,
      total_value: totalValue,
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (proposalError) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar proposta.", proposalError);
  }
  if (!proposal) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar proposta.");
  }

  const { error: itemsError } = await supabase.from("proposal_items").insert(
    parsed.items.map((item) => ({
      organization_id: organizationId,
      proposal_id: proposal.id,
      service_type_id: item.serviceTypeId,
      description: item.description ?? null,
      amount: item.amount,
    })),
  );

  if (itemsError) {
    throw new AppError("DATABASE_ERROR", "Proposta criada, mas falhou ao salvar os serviços.", itemsError);
  }

  return proposal;
}

export async function updateProposalStatus(input: unknown): Promise<Proposal> {
  const parsed = updateProposalStatusSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ProposalsMutationClient;

  const { data: existing, error: existingError } = await supabase
    .from("proposals")
    .select("*")
    .eq("id", parsed.proposalId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (existingError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar proposta.", existingError);
  }
  if (!existing) {
    throw new AppError("NOT_FOUND", "Proposta não encontrada.");
  }
  if (!VALID_TRANSITIONS[existing.status].includes(parsed.status)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Não é possível mudar de "${existing.status}" para "${parsed.status}".`,
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from("proposals")
    .update({ status: parsed.status })
    .eq("id", parsed.proposalId)
    .eq("organization_id", organizationId)
    .select("*")
    .single();

  if (updateError) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar status da proposta.", updateError);
  }
  if (!updated) {
    throw new AppError("DATABASE_ERROR", "Falha ao atualizar status da proposta.");
  }
  return updated;
}
