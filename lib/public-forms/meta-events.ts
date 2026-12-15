// Marcos de conversão de formulários para a Meta — PREPARAÇÃO, desativada.
// Nada aqui envia requisição. O envio real (CAPI) reutilizará lib/integrations/meta
// (já existente para Purchase) e só pode ser ligado após validar nomes/configuração.
// Dados enviados: apenas identificadores técnicos. Nunca respostas, faturamento,
// qualificação detalhada, nome, telefone ou e-mail em claro.
export const FORM_META_MILESTONES = {
  IDENTIFIED: { eventName: "Lead", description: "Contato identificado (WhatsApp válido)." },
  QUALIFIED: { eventName: "QualifiedLead", description: "Sessão qualificada (evento personalizado)." },
  SCHEDULED: { eventName: "Schedule", description: "Agendamento CONFIRMADO (não o clique)." },
  WON: { eventName: "Purchase", description: "Contrato fechado — já enviado pelo fluxo existente (conversion_events); não duplicar." },
} as const;
export type FormMetaMilestone = keyof typeof FORM_META_MILESTONES;

export interface FormMetaEvent {
  event_name: string;
  event_id: string; // igual no Pixel (navegador) e na CAPI (servidor) para deduplicação
  event_time: number;
  action_source: "website";
  custom_data: Record<string, never>;
}

export function formMetaEventsEnabled(env: string | undefined = process.env.FORMS_META_EVENTS_ENABLED): boolean {
  return env === "true";
}

// ID determinístico por sessão e marco: retentativas e navegador+servidor colapsam num só evento.
export function formMetaEventId(milestone: FormMetaMilestone, sessionId: string): string {
  return `forms:${milestone.toLowerCase()}:${sessionId}`;
}

export function buildFormMetaEvent(milestone: Exclude<FormMetaMilestone, "WON">, sessionId: string, at: Date): FormMetaEvent {
  return { event_name: FORM_META_MILESTONES[milestone].eventName, event_id: formMetaEventId(milestone, sessionId), event_time: Math.floor(at.getTime() / 1000), action_source: "website", custom_data: {} };
}
