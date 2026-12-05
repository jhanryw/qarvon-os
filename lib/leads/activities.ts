import { z } from "zod";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";

// Fase 4, item 5: histórico de interações/anotações por lead
// (lead_activities, migration 20261206090200). Tabela ainda não existe em
// types/database.ts (migration não aplicada em nenhum ambiente ainda) —
// mesmo padrão de tipagem local mínima já usado em
// lib/integrations/leads/service.ts, até os tipos serem regenerados.
export type LeadActivityType =
  | "CALL"
  | "WHATSAPP"
  | "MEETING"
  | "NOTE"
  | "EMAIL"
  | "FOLLOW_UP"
  | "PROPOSAL";

export interface LeadActivity {
  id: string;
  lead_id: string;
  type: LeadActivityType;
  note: string | null;
  occurred_at: string;
  created_by: string | null;
  created_at: string;
}

interface LeadActivitiesClient {
  from(table: "lead_activities"): {
    select(columns: string): {
      eq(column: string, value: string): {
        order(column: string, opts: { ascending: boolean }): Promise<{
          data: LeadActivity[] | null;
          error: { message: string } | null;
        }>;
      };
    };
    insert(payload: {
      organization_id: string;
      lead_id: string;
      type: LeadActivityType;
      note: string | null;
      created_by: string | null;
    }): {
      select(columns: string): {
        single(): Promise<{ data: LeadActivity | null; error: { message: string } | null }>;
      };
    };
  };
}

export const createLeadActivitySchema = z.object({
  leadId: z.string().uuid(),
  type: z.enum(["CALL", "WHATSAPP", "MEETING", "NOTE", "EMAIL", "FOLLOW_UP", "PROPOSAL"]),
  note: z.string().trim().min(1).max(4000).optional().nullable(),
});
export type CreateLeadActivityInput = z.infer<typeof createLeadActivitySchema>;

export async function listLeadActivities(leadId: string): Promise<LeadActivity[]> {
  const supabase = (await createSupabaseClient()) as unknown as LeadActivitiesClient;

  const { data, error } = await supabase
    .from("lead_activities")
    .select("*")
    .eq("lead_id", leadId)
    .order("occurred_at", { ascending: false });

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar histórico do lead.", error);
  }
  return data ?? [];
}

export async function createLeadActivity(input: unknown): Promise<LeadActivity> {
  const parsed = createLeadActivitySchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as LeadActivitiesClient;

  const { data, error } = await supabase
    .from("lead_activities")
    .insert({
      organization_id: organizationId,
      lead_id: parsed.leadId,
      type: parsed.type,
      note: parsed.note ?? null,
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar interação.", error);
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao registrar interação.");
  }
  return data;
}
