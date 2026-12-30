import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/errors";

export interface WhatsAppMessageRecord {
  id: string;
  created_at: string;
  recipient: string;
  template_name: string;
  template_language: string;
  status: "ACCEPTED" | "FAILED";
  meta_message_id: string | null;
  error_code: number | null;
  error_message: string | null;
}

export type NewWhatsAppMessage = Omit<WhatsAppMessageRecord, "id" | "created_at"> & {
  organization_id: string;
  created_by: string;
  meta_message_status: string | null;
  error_subcode: number | null;
};

// Escrita só com service_role (a tabela não tem policy de INSERT); o chamador já passou por requireWhatsAppAccess.
export async function recordMessage(row: NewWhatsAppMessage): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
    const db = createAdminClient() as any;
    const { error } = await db.from("whatsapp_messages").insert(row);
    if (error) logSupabaseError("whatsapp_messages.insert", error);
    return !error;
  } catch (error) {
    logSupabaseError("whatsapp_messages.insert", error);
    return false;
  }
}

/** null = histórico indisponível (ex.: migration não aplicada) — nunca confundido com "sem envios". */
export async function listMessages(organizationId: string): Promise<WhatsAppMessageRecord[] | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
  const db = (await createClient()) as any;
  const { data, error } = await db
    .from("whatsapp_messages")
    .select("id,created_at,recipient,template_name,template_language,status,meta_message_id,error_code,error_message")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) {
    logSupabaseError("whatsapp_messages.select", error);
    return null;
  }
  return data as WhatsAppMessageRecord[];
}
