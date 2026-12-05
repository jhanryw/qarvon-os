import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { z } from "zod";

// Rateio da mensalidade/valor contratual entre categorias financeiras
// por serviço vinculado ao contrato (docs/DECISIONS.md #43). Uma única
// cobrança ao cliente nunca é duplicada — isto é só a classificação
// interna usada ao gerar a próxima competência (lib/finance/mutations.ts
// writeReceivableCategorySplits). Editar aqui nunca altera classificações
// já geradas (snapshot em receivable_category_splits).

export interface ContractServiceAllocation {
  contractServiceId: string;
  clientServiceId: string;
  serviceTypeName: string;
  clientServiceAmount: string;
  allocatedAmount: string;
  defaultCategoryId: string | null;
  categoryId: string | null;
}

interface GenericReadClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
        in(column: string, values: string[]): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
        maybeSingle(): Promise<{ data: unknown | null; error: { message: string } | null }>;
      };
    };
  };
}

export async function listContractServiceAllocations(contractId: string): Promise<ContractServiceAllocation[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as GenericReadClient;

  const { data: contractServicesData, error: csError } = await supabase
    .from("contract_services")
    .select("id, client_service_id, allocated_amount, financial_category_id")
    .eq("organization_id", organizationId)
    .eq("contract_id", contractId);
  if (csError) throw new AppError("DATABASE_ERROR", "Falha ao consultar serviços do contrato.", csError);
  const contractServices = (contractServicesData ?? []) as unknown as Array<{
    id: string;
    client_service_id: string;
    allocated_amount: string;
    financial_category_id: string | null;
  }>;
  if (contractServices.length === 0) return [];

  const clientServiceIds = [...new Set(contractServices.map((cs) => cs.client_service_id))];
  const { data: clientServicesData, error: clError } = await supabase
    .from("client_services")
    .select("id, service_type_id, amount")
    .eq("organization_id", organizationId)
    .in("id", clientServiceIds);
  if (clError) throw new AppError("DATABASE_ERROR", "Falha ao consultar serviços contratados.", clError);
  const clientServices = (clientServicesData ?? []) as unknown as Array<{
    id: string;
    service_type_id: string;
    amount: string;
  }>;

  const serviceTypeIds = [...new Set(clientServices.map((cs) => cs.service_type_id))];
  const { data: serviceTypesData, error: stError } = await supabase
    .from("service_types")
    .select("id, name, default_financial_category_id")
    .eq("organization_id", organizationId)
    .in("id", serviceTypeIds);
  if (stError) throw new AppError("DATABASE_ERROR", "Falha ao consultar tipos de serviço.", stError);
  const serviceTypes = (serviceTypesData ?? []) as unknown as Array<{
    id: string;
    name: string;
    default_financial_category_id: string | null;
  }>;

  const clientServiceById = new Map(clientServices.map((cs) => [cs.id, cs]));
  const serviceTypeById = new Map(serviceTypes.map((st) => [st.id, st]));

  return contractServices.map((cs) => {
    const clientService = clientServiceById.get(cs.client_service_id);
    const serviceType = clientService ? serviceTypeById.get(clientService.service_type_id) : undefined;
    return {
      contractServiceId: cs.id,
      clientServiceId: cs.client_service_id,
      serviceTypeName: serviceType?.name ?? "Serviço",
      clientServiceAmount: clientService?.amount ?? "0",
      allocatedAmount: cs.allocated_amount,
      defaultCategoryId: serviceType?.default_financial_category_id ?? null,
      categoryId: cs.financial_category_id,
    };
  });
}

export const saveContractServiceAllocationsSchema = z.object({
  contractId: z.string().uuid(),
  allocations: z
    .array(
      z.object({
        contractServiceId: z.string().uuid(),
        allocatedAmount: z.coerce.number().min(0),
        categoryId: z.string().uuid().nullable(),
      }),
    )
    .min(1),
});
export type SaveContractServiceAllocationsInput = z.infer<typeof saveContractServiceAllocationsSchema>;

interface GenericMutationClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{ data: unknown | null; error: { message: string } | null }>;
        };
      };
    };
    update(payload: Record<string, unknown>): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
}

// Valida que a soma do rateio bate exatamente com o valor da obrigação
// financeira do contrato (mensal se RECURRING, total se ONE_TIME) —
// instrução explícita do usuário: nunca deixar a soma divergir do valor
// cobrado do cliente.
export async function saveContractServiceAllocations(input: unknown): Promise<void> {
  const parsed = saveContractServiceAllocationsSchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as GenericMutationClient;

  const { data: contract, error: contractError } = await supabase
    .from("contracts")
    .select("billing_type, monthly_value, total_value")
    .eq("id", parsed.contractId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contractError) throw new AppError("DATABASE_ERROR", "Falha ao consultar contrato.", contractError);
  if (!contract) throw new AppError("NOT_FOUND", "Contrato não encontrado.");

  const { billing_type, monthly_value, total_value } = contract as {
    billing_type: "ONE_TIME" | "RECURRING";
    monthly_value: string | null;
    total_value: string | null;
  };
  const targetAmount = Number(billing_type === "RECURRING" ? monthly_value ?? 0 : total_value ?? 0);
  const allocatedTotal = parsed.allocations.reduce((sum, a) => sum + a.allocatedAmount, 0);
  if (Math.abs(allocatedTotal - targetAmount) > 0.01) {
    throw new AppError(
      "VALIDATION_ERROR",
      `A soma do rateio (${allocatedTotal.toFixed(2)}) precisa ser igual ao valor do contrato (${targetAmount.toFixed(2)}).`,
    );
  }

  for (const allocation of parsed.allocations) {
    const { error } = await supabase
      .from("contract_services")
      .update({
        allocated_amount: allocation.allocatedAmount,
        financial_category_id: allocation.categoryId,
      })
      .eq("id", allocation.contractServiceId)
      .eq("organization_id", organizationId);
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao salvar rateio do contrato.", error);
  }
}
