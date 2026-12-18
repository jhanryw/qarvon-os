import { z } from "zod";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";

// Aditivos (migration 20270107100000): registro numerado e imutável de alterações de um
// contrato ATIVO. O histórico original (valores, vigências) nunca é sobrescrito.
export interface ContractAmendment {
  id: string;
  number: number;
  kind: "AMOUNT_CHANGE" | "SERVICE_END" | "SERVICE_ADD" | "TERM_EXTENSION";
  effective_on: string;
  client_service_id: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  description: string;
  created_at: string;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const amendmentSchema = z.object({
  contractId: z.string().uuid(),
  kind: z.enum(["AMOUNT_CHANGE", "SERVICE_END", "SERVICE_ADD", "TERM_EXTENSION"]),
  effectiveOn: date,
  description: z.string().trim().min(1, "Descreva o aditivo").max(1000),
  clientServiceId: z.string().uuid().optional().nullable(),
  newAmount: z.number().min(0).max(99_999_999).optional().nullable(),
  newEndsAt: date.optional().nullable(),
}).superRefine((v, ctx) => {
  if (v.kind === "AMOUNT_CHANGE" && (v.newAmount == null || !v.clientServiceId)) ctx.addIssue({ code: "custom", message: "Informe o serviço e o novo valor." });
  if ((v.kind === "SERVICE_END" || v.kind === "SERVICE_ADD") && !v.clientServiceId) ctx.addIssue({ code: "custom", message: "Informe o serviço." });
  if (v.kind === "TERM_EXTENSION" && !v.newEndsAt) ctx.addIssue({ code: "custom", message: "Informe a nova data de término." });
});

const RPC_ERRORS: Record<string, string> = {
  QARVON_CONTRACT_NOT_ACTIVE: "Só contratos ativos recebem aditivo.",
  QARVON_SERVICE_REQUIRED: "Informe o serviço.",
  QARVON_SERVICE_NOT_IN_CONTRACT: "Esse serviço não faz parte do contrato.",
  QARVON_SERVICE_ALREADY_IN_CONTRACT: "Esse serviço já está no contrato.",
  QARVON_INVALID_DATE: "Data inválida para este aditivo.",
  QARVON_ALREADY_ENDED: "O serviço já está encerrado nessa data.",
  QARVON_NO_CHANGE: "O novo valor é igual ao atual.",
  QARVON_NOT_FOUND: "Contrato ou serviço não encontrado.",
};

interface Rpc { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }> }

export async function registerContractAmendment(input: unknown): Promise<ContractAmendment> {
  const p = amendmentSchema.parse(input);
  const supabase = (await createSupabaseClient()) as unknown as Rpc;
  const { data, error } = await supabase.rpc("register_contract_amendment", {
    p_contract_id: p.contractId, p_kind: p.kind, p_effective: p.effectiveOn, p_description: p.description,
    p_client_service_id: p.clientServiceId ?? null, p_new_amount: p.newAmount ?? null, p_new_ends_at: p.newEndsAt ?? null,
  });
  if (error) {
    const code = Object.keys(RPC_ERRORS).find((c) => error.message?.includes(c));
    throw new AppError(code ? "VALIDATION_ERROR" : "DATABASE_ERROR", code ? RPC_ERRORS[code] : "Falha ao registrar o aditivo (a migration 20270107100000 foi aplicada?).", error);
  }
  return data as ContractAmendment;
}

export async function listContractAmendments(contractId: string): Promise<ContractAmendment[]> {
  const supabase = (await createSupabaseClient()) as unknown as {
    from(t: string): { select(c: string): { eq(c: string, v: string): { order(c: string, o: { ascending: boolean }): PromiseLike<{ data: ContractAmendment[] | null; error: unknown }> } } };
  };
  const { data, error } = await supabase.from("contract_amendments").select("id, number, kind, effective_on, client_service_id, old_value, new_value, description, created_at").eq("contract_id", contractId).order("number", { ascending: true });
  if (error) return []; // tabela ausente (migration pendente) não derruba a página do contrato
  return data ?? [];
}

export async function listContractServiceIds(contractId: string): Promise<string[]> {
  const supabase = (await createSupabaseClient()) as unknown as {
    from(t: string): { select(c: string): { eq(c: string, v: string): PromiseLike<{ data: Array<{ client_service_id: string }> | null }> } };
  };
  const { data } = await supabase.from("contract_services").select("client_service_id").eq("contract_id", contractId);
  return (data ?? []).map((l) => l.client_service_id);
}

// Aplica ao valor mensal do contrato os aditivos cuja vigência já chegou (idempotente; falha silenciosa).
export async function applyDueAmendments(): Promise<void> {
  try {
    const supabase = (await createSupabaseClient()) as unknown as Rpc;
    await supabase.rpc("apply_due_contract_amendments", {});
  } catch { /* migration pendente ou indisponível: nunca derruba a página */ }
}

// Job diário (service_role): aplica por organização, no fuso dela, os aditivos cuja vigência chegou.
export async function applyDueAmendmentsAllOrganizations(): Promise<Array<{ organizationId: string; applied: number }>> {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient() as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: Array<{ organization_id: string; applied: number }> | null; error: { message?: string } | null }> };
  const { data, error } = await admin.rpc("apply_due_contract_amendments_all", {});
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao aplicar aditivos vencidos.", error);
  return (data ?? []).map((r) => ({ organizationId: r.organization_id, applied: r.applied }));
}
