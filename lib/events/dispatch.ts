// Hook de eventos de domínio — "lead.created" (lead novo e qualificado)
// também dispara a geração automática do link de agendamento público
// (docs/specs/06-scheduling.md: "formulário iniciado → ... → lead
// recebido pelo ERP → geração automática de link de agendamento"). O
// transporte de outros eventos (Telegram/push/notification center) é
// decisão de produto ainda não tomada; só loga estruturado.
//
// Chamado pelo caller SEMPRE aguardado (await) dentro de um try/catch, ANTES
// da resposta HTTP ser construída — nunca depois de um `return`. Falha aqui
// nunca deve virar erro para quem chamou: no momento em que este hook é
// disparado, o efeito principal (ex.: lead criado) já está commitado.
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { issuePublicBookingLinkSystem } from "@/lib/scheduling/public-booking";
import { sendBookingEmail } from "@/lib/scheduling/email";

export type DomainEventName = "lead.created" | "lead.returned";

export interface DomainEventPayload {
  leadId: string;
  submissionId: string;
  isNewLead: boolean;
  occurredAt: string;
}

interface LeadContactLookupClient {
  from(table: "leads"): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): Promise<{ data: { name: string; email: string | null } | null; error: unknown }>;
      };
    };
  };
}

async function resolveBaseUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("host");
  const protocol = host?.startsWith("localhost") ? "http" : "https";
  return `${protocol}://${host}`;
}

// Só na criação de um lead novo (nunca em replay/retorno de lead
// existente — ver is_new_lead em create_lead_from_integration): gerar um
// link a cada reenvio duplicaria links sem necessidade.
async function autoIssueBookingLink(leadId: string): Promise<void> {
  const baseUrl = await resolveBaseUrl();
  const url = await issuePublicBookingLinkSystem(leadId, baseUrl);

  const admin = createAdminClient() as unknown as LeadContactLookupClient;
  const { data: lead } = await admin.from("leads").select("name, email").eq("id", leadId).maybeSingle();

  await sendBookingEmail({
    to: lead?.email ?? null,
    subject: "Agende sua conversa com a Qarvon Media",
    bodyText: `Olá${lead?.name ? `, ${lead.name}` : ""}! Escolha um horário para conversarmos: ${url}`,
  });
}

export async function dispatchDomainEvent(
  name: DomainEventName,
  payload: DomainEventPayload,
): Promise<void> {
  console.info(`[domain-event] ${name}`, payload);

  if (name === "lead.created" && payload.isNewLead) {
    try {
      await autoIssueBookingLink(payload.leadId);
    } catch (error) {
      console.error("dispatchDomainEvent: falha ao gerar link de agendamento automático", error);
    }
  }
}
