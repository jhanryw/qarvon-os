import { createClient } from "@/lib/supabase/server";
import { AppError, mapQarvonError, logSupabaseError } from "@/lib/errors";
import { updateOrganizationSettingsSchema } from "@/lib/organizations/schemas";
import type { Database } from "@/types/database";

export type Organization = Database["public"]["Tables"]["organizations"]["Row"];

// Única forma de alterar os campos cadastrais da organização — a RPC
// (supabase/migrations/20261208100000) é SECURITY DEFINER e já valida
// ADMIN internamente; não há policy de UPDATE em organizations, então um
// update direto via .from("organizations") sempre falharia por RLS.
export async function updateOrganizationSettings(input: unknown): Promise<Organization> {
  const parsed = updateOrganizationSettingsSchema.parse(input);
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("update_organization_settings", {
    p_legal_name: parsed.legalName ?? null,
    p_tax_id: parsed.taxId ?? null,
    p_address: parsed.address ?? null,
    p_phone: parsed.phone ?? null,
    p_email: parsed.email ?? null,
    p_logo_url: parsed.logoUrl ?? null,
    p_timezone: parsed.timezone,
  });

  if (error) {
    logSupabaseError("updateOrganizationSettings", error);
    throw mapQarvonError(error, "Falha ao salvar as configurações da organização.");
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar as configurações da organização.");
  }
  return data;
}
