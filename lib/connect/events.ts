// Ponto único de eventos de domínio do Connect: dispara automações e webhooks de saída.
import type { Deps } from "@/lib/connect/messaging";
import { startRunsForEvent } from "@/lib/connect/automations";
import { queueOutbound } from "@/lib/connect/outbound";
import type { Company, Json } from "@/lib/connect/types";

export async function emit(deps: Deps, company: Company, event: { type: string; contactId: string; key: string; data?: Record<string, Json>; depth?: number }) {
  try {
    await startRunsForEvent(deps, company, event);
    await queueOutbound(deps, company, event.type, { contact_id: event.contactId, ...(event.data ?? {}) });
  } catch (error) {
    // O fato já está gravado; falha em consumidor não desfaz a ingestão.
    console.error("[connect:emit]", event.type, error instanceof Error ? error.message : "erro");
  }
}
