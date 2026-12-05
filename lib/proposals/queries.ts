import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";

// Fase 4, item 7: propostas comerciais (proposals/proposal_items, migration
// 20261206090300). Tipagem local mínima — mesmo padrão de
// lib/leads/activities.ts — porque as tabelas ainda não existem em
// types/database.ts (regen pendente, fora de escopo desta etapa).
export type ProposalStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED";

export interface Proposal {
  id: string;
  organization_id: string;
  lead_id: string;
  title: string;
  status: ProposalStatus;
  total_value: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProposalItem {
  id: string;
  organization_id: string;
  proposal_id: string;
  service_type_id: string;
  description: string | null;
  amount: string;
  created_at: string;
}

export interface ProposalWithItems extends Proposal {
  items: ProposalItem[];
}

interface Filterable<T> {
  eq(column: string, value: string): Filterable<T>;
  in(column: string, values: string[]): Promise<{ data: T[] | null; error: { message: string } | null }>;
  order(column: string, opts: { ascending: boolean }): Promise<{
    data: T[] | null;
    error: { message: string } | null;
  }>;
  select(columns: string): Filterable<T>;
  single(): Promise<{ data: T | null; error: { message: string } | null }>;
}

interface ProposalsClient {
  from(table: "proposals"): {
    select(columns: string): Filterable<Proposal>;
    insert(payload: {
      organization_id: string;
      lead_id: string;
      title: string;
      note: string | null;
      total_value: number;
      created_by: string | null;
    }): { select(columns: string): Filterable<Proposal> };
    update(payload: { status: ProposalStatus }): Filterable<Proposal>;
  };
  from(table: "proposal_items"): {
    select(columns: string): Filterable<ProposalItem>;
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

// Propostas de um lead, com os itens já agrupados — usado no painel dentro
// do drawer de edição do lead (histórico comercial, Fase 4 item 7).
export async function listProposalsByLead(leadId: string): Promise<ProposalWithItems[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ProposalsClient;

  const { data: proposals, error: proposalsError } = await supabase
    .from("proposals")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (proposalsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar propostas.", proposalsError);
  }
  if (!proposals || proposals.length === 0) return [];

  const proposalIds = proposals.map((p) => p.id);
  const { data: items, error: itemsError } = await supabase
    .from("proposal_items")
    .select("*")
    .eq("organization_id", organizationId)
    .in("proposal_id", proposalIds);

  if (itemsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar itens das propostas.", itemsError);
  }

  return proposals.map((proposal) => ({
    ...proposal,
    items: (items ?? []).filter((item) => item.proposal_id === proposal.id),
  }));
}

// Propostas da organização dentro de um período — base do dashboard
// comercial (Fase 4 item 12: propostas enviadas/aceitas/perdidas, ticket
// médio). Sem join com lead aqui — o dashboard só precisa de status/valor.
export async function listProposalsInPeriod(from: string, to: string): Promise<Proposal[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ProposalsClient;

  const { data, error } = await supabase
    .from("proposals")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar propostas.", error);
  }
  // Filtro de período em JS: o volume de propostas de uma agência de 3
  // pessoas é baixo o bastante para não justificar passar from/to como
  // parâmetros de query separados (evita duplicar a lógica de range em
  // múltiplos lugares — mesmo range usado no restante do dashboard).
  return (data ?? []).filter((p) => p.created_at >= from && p.created_at <= to);
}
