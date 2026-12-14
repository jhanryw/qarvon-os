import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";

// Fase 6 (Contratos, migrations 20261206150000-150200). Tipagem local
// mínima — mesmo padrão de lib/proposals/queries.ts — porque as tabelas
// ainda não existem em types/database.ts (regen pendente, fora de escopo
// desta etapa).
export type ContractStatus = "DRAFT" | "ACTIVE" | "EXPIRED" | "TERMINATED";
export type ContractBillingType = "ONE_TIME" | "RECURRING";

export interface ContractTemplate {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContractTemplateSection {
  id: string;
  organization_id: string;
  template_id: string;
  position: number;
  heading: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface ContractTemplateWithSections extends ContractTemplate {
  sections: ContractTemplateSection[];
}

export interface Contract {
  id: string;
  organization_id: string;
  client_id: string;
  proposal_id: string | null;
  template_id: string | null;
  title: string;
  status: ContractStatus;
  billing_type: ContractBillingType;
  monthly_value: string | null;
  total_value: string | null;
  billing_day: number | null;
  payment_method: string | null;
  starts_at: string | null;
  ends_at: string | null;
  term_months: number | null;
  auto_renew: boolean;
  renewal_notice_days: number | null;
  termination_notice_days: number | null;
  termination_fee_percent: string | null;
  signed_file_url: string | null;
  signed_at: string | null;
  terminated_reason: string | null;
  renewed_from_contract_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractWithClient extends Contract {
  client: { id: string; trade_name: string } | null;
}

export interface ContractVersion {
  id: string;
  organization_id: string;
  contract_id: string;
  version_number: number;
  rendered_content: string;
  generated_by: string | null;
  created_at: string;
}

interface ContractTemplatesFilter {
  eq(column: string, value: string | boolean): ContractTemplatesFilter;
  order(column: string, opts: { ascending: boolean }): Promise<{
    data: ContractTemplate[] | null;
    error: { message: string } | null;
  }>;
  maybeSingle(): Promise<{ data: ContractTemplate | null; error: { message: string } | null }>;
}

interface ContractsQueryClient {
  from(table: "contract_templates"): {
    select(columns: string): ContractTemplatesFilter;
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
  };
  from(table: "contracts"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: Contract[] | null;
            error: { message: string } | null;
          }>;
          maybeSingle(): Promise<{ data: Contract | null; error: { message: string } | null }>;
        };
        order(column: string, opts: { ascending: boolean }): Promise<{
          data: Contract[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
  from(table: "contract_versions"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: ContractVersion[] | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
  from(table: "clients"): {
    select(columns: string): {
      eq(column: string, value: string): {
        in(column: string, values: string[]): Promise<{
          data: Array<{ id: string; trade_name: string }> | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
  from(table: "contract_status_history"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: ContractStatusHistoryEntry[] | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
  from(table: "contract_template_versions"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: ContractTemplateVersionEntry[] | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
}

export async function listContractTemplates(
  options: { activeOnly?: boolean } = {},
): Promise<ContractTemplate[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const base = supabase.from("contract_templates").select("*").eq("organization_id", organizationId);
  const { data, error } = options.activeOnly
    ? await base.eq("active", true).order("name", { ascending: true })
    : await base.order("name", { ascending: true });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar modelos de contrato.", error);
  }
  return data ?? [];
}

export async function getContractTemplateWithSections(
  templateId: string,
): Promise<ContractTemplateWithSections> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data: template, error: templateError } = await supabase
    .from("contract_templates")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", templateId)
    .maybeSingle();

  if (templateError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar modelo de contrato.", templateError);
  }
  if (!template) {
    throw new AppError("NOT_FOUND", "Modelo de contrato não encontrado.");
  }

  const { data: sections, error: sectionsError } = await supabase
    .from("contract_template_sections")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("template_id", templateId)
    .order("position", { ascending: true });

  if (sectionsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar cláusulas do modelo.", sectionsError);
  }

  return { ...template, sections: sections ?? [] };
}

export async function listContracts(): Promise<ContractWithClient[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data: contracts, error } = await supabase
    .from("contracts")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contratos.", error);
  }
  if (!contracts || contracts.length === 0) return [];

  const clientIds = [...new Set(contracts.map((c) => c.client_id))];
  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name")
    .eq("organization_id", organizationId)
    .in("id", clientIds);

  if (clientsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes dos contratos.", clientsError);
  }

  return contracts.map((contract) => ({
    ...contract,
    client: (clients ?? []).find((c) => c.id === contract.client_id) ?? null,
  }));
}

export async function getContractById(contractId: string): Promise<ContractWithClient> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data: contract, error } = await supabase
    .from("contracts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", contractId)
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contrato.", error);
  }
  if (!contract) {
    throw new AppError("NOT_FOUND", "Contrato não encontrado.");
  }

  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name")
    .eq("organization_id", organizationId)
    .in("id", [contract.client_id]);

  if (clientsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar cliente do contrato.", clientsError);
  }

  return { ...contract, client: clients?.[0] ?? null };
}

export async function listContractVersions(contractId: string): Promise<ContractVersion[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data, error } = await supabase
    .from("contract_versions")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("contract_id", contractId)
    .order("version_number", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar versões do contrato.", error);
  }
  return data ?? [];
}

export interface ContractStatusHistoryEntry {
  id: string;
  organization_id: string;
  contract_id: string;
  from_status: ContractStatus;
  to_status: ContractStatus;
  note: string | null;
  changed_by: string | null;
  created_at: string;
}

export async function listContractStatusHistory(contractId: string): Promise<ContractStatusHistoryEntry[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data, error } = await supabase
    .from("contract_status_history")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("contract_id", contractId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar histórico do contrato.", error);
  }
  return data ?? [];
}

export interface ContractTemplateVersionEntry {
  id: string;
  organization_id: string;
  template_id: string;
  version_number: number;
  sections_snapshot: Array<{ position: number; heading: string; body: string }>;
  created_by: string | null;
  created_at: string;
}

export async function listContractTemplateVersions(
  templateId: string,
): Promise<ContractTemplateVersionEntry[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data, error } = await supabase
    .from("contract_template_versions")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("template_id", templateId)
    .order("version_number", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar versões do modelo.", error);
  }
  return data ?? [];
}

// Contratos de um cliente — usado na página do cliente (docs/specs/
// 02-clients.md), não precisa de paginação: volume por cliente é baixo.
export async function listContractsByClient(clientId: string): Promise<Contract[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as ContractsQueryClient;

  const { data, error } = await supabase
    .from("contracts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar contratos do cliente.", error);
  }
  return data ?? [];
}

const EXPIRATION_ALERT_WINDOW_DAYS = 30;

export interface ContractAttentionItem extends ContractWithClient {
  attentionReason: "EXPIRING_SOON" | "PAST_END_DATE";
}

// Alertas de vencimento/renovação (docs/specs/07-contracts.md): contrato
// ACTIVE cujo ends_at já passou (devia ter sido encerrado/renovado) ou
// está a até 30 dias de vencer. Calculado na consulta, não armazenado —
// não depende de job/cron (Resend ainda não configurado, CLAUDE.md §14).
//
// Aceita `contracts` já carregado para quem (como a página de Contratos)
// já chamou listContracts() na mesma requisição — evita repetir as duas
// consultas (contracts + clients) que listContracts() faz internamente
// (auditoria de performance fase 2). Quem só precisa dos alertas (ex.:
// dashboard gerencial) continua sem passar nada, e a função busca sozinha.
export async function listContractsNeedingAttention(
  contracts?: ContractWithClient[],
): Promise<ContractAttentionItem[]> {
  const resolvedContracts = contracts ?? (await listContracts());
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const windowEnd = addDays(today, EXPIRATION_ALERT_WINDOW_DAYS);

  return resolvedContracts
    .filter((c) => c.status === "ACTIVE" && c.ends_at)
    .map((c) => {
      const endsAt = c.ends_at!;
      const reason: ContractAttentionItem["attentionReason"] | null =
        endsAt < today ? "PAST_END_DATE" : endsAt <= windowEnd ? "EXPIRING_SOON" : null;
      return reason ? { ...c, attentionReason: reason } : null;
    })
    .filter((c): c is ContractAttentionItem => c !== null);
}

export interface ContractSummary {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  status: Contract["status"];
  billing_type: string;
  monthly_value: string | null;
  total_value: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

// Visão comercial (ADMIN/SALES): só o resumo, via função SECURITY DEFINER —
// SALES não tem SELECT na tabela contracts (B13).
export async function listContractSummaries(clientId?: string): Promise<ContractSummary[]> {
  await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as {
    rpc(
      fn: "list_contract_summaries",
      args: { p_client_id: string | null },
    ): Promise<{ data: ContractSummary[] | null; error: { message: string } | null }>;
  };
  const { data, error } = await supabase.rpc("list_contract_summaries", { p_client_id: clientId ?? null });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar contratos.", error);
  return data ?? [];
}
