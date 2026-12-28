import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import type { Tables } from "@/types/database";

export type CommercialRecord = Tables<"commercial_records">;

// RLS decide o que cada papel enxerga; o filtro por organização é redundante de propósito.
export async function listCommercialRecords(leadId: string) {
  const { organization } = await getTenantContext();
  const db = await createClient();
  const [lead, records] = await Promise.all([
    db.from("leads").select("id,name,company,segment").eq("id", leadId).eq("organization_id", organization.id).maybeSingle(),
    db.from("commercial_records").select("*").eq("lead_id", leadId).eq("organization_id", organization.id).order("version", { ascending: false }),
  ]);
  return { lead: lead.data, records: records.data ?? [], unavailable: !!records.error };
}
