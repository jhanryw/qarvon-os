import { z } from "zod";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { escapeIlikeTerm, computePageRange } from "@/lib/leads/queries";
import { listClientsSchema, type ListClientsInput } from "@/lib/clients/schemas";
import type { Tables } from "@/types/database";

export type Client = Tables<"clients">;
export type ServiceType = Tables<"service_types">;
export type ClientService = Tables<"client_services">;

export interface ListClientsResult {
  clients: Client[];
  page: number;
  pageSize: number;
  total: number;
}

// Mesmo padrão de listLeads (lib/leads/queries.ts): organização sempre do
// contexto do servidor, busca por ILIKE em trade_name/legal_name.
export async function listClients(
  input: ListClientsInput = {},
): Promise<ListClientsResult> {
  const parsed = listClientsSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { from, to } = computePageRange(parsed.page, parsed.pageSize);

  let query = supabase
    .from("clients")
    .select("*", { count: "exact" })
    .eq("organization_id", organizationId)
    .order("trade_name", { ascending: true })
    .range(from, to);

  if (parsed.search) {
    const term = `%${escapeIlikeTerm(parsed.search)}%`;
    query = query.or(`trade_name.ilike.${term},legal_name.ilike.${term}`);
  }
  if (parsed.status) {
    query = query.eq("status", parsed.status);
  }
  query = parsed.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", error);
  }

  return {
    clients: data,
    page: parsed.page,
    pageSize: parsed.pageSize,
    total: count ?? 0,
  };
}

// Só aceita clientId — organização vem sempre do contexto do servidor. Um
// UUID de outro tenant se comporta como "não encontrado" (mesmo padrão de
// getLeadById).
export async function getClientById(clientId: string): Promise<Client> {
  if (!z.string().uuid().safeParse(clientId).success) {
    throw new AppError("NOT_FOUND", "Cliente não encontrado.");
  }

  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar cliente.", error);
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Cliente não encontrado.");
  }
  return data;
}

export interface ListServiceTypesOptions {
  includeInactive?: boolean;
}

export async function listServiceTypes(
  options: ListServiceTypesOptions = {},
): Promise<ServiceType[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  let query = supabase
    .from("service_types")
    .select("*")
    .eq("organization_id", organizationId)
    .order("name", { ascending: true });

  if (!options.includeInactive) {
    query = query.eq("active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar tipos de serviço.",
      error,
    );
  }
  return data;
}

// Serviços contratados por um cliente — usado na página individual
// (docs/specs/02-clients.md §3) para listar e para decidir quais seções
// específicas de serviço exibir.
export async function listClientServices(
  clientId: string,
): Promise<ClientService[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("client_services")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new AppError(
      "DATABASE_ERROR",
      "Falha ao consultar serviços do cliente.",
      error,
    );
  }
  return data;
}

// Fase 4, item 8: sugestão de cliente possivelmente já existente para a UI
// oferecer ANTES de fechar um negócio — nunca usada para unificar
// automaticamente (close_lead_won só unifica por WhatsApp exato, ver
// migration 20261206100000). Nome parecido é só um candidato para o
// humano confirmar ou descartar.
export async function findClientNameMatches(name: string): Promise<Client[]> {
  const term = name.trim();
  if (!term) return [];

  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();

  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .eq("organization_id", organizationId)
    .ilike("trade_name", `%${escapeIlikeTerm(term)}%`)
    .limit(5);

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao buscar clientes semelhantes.", error);
  }
  return data ?? [];
}
