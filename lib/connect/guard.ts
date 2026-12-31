// Única regra de "pode enviar?". Aplicada ao enfileirar e de novo imediatamente antes do POST. Pura e testada.
import type { Company, Contact, MessageOrigin } from "@/lib/connect/types";

export const SERVICE_WINDOW_MS = 24 * 3600_000;
export type Category = "MARKETING" | "UTILITY" | "AUTHENTICATION" | "SERVICE";

export interface SendCheck {
  globalEnabled: boolean;
  company: Pick<Company, "sending_enabled" | "emergency_stop" | "test_mode" | "test_recipients" | "timezone" | "send_window_start" | "send_window_end" | "send_days" | "marketing_cap_count" | "marketing_cap_days">;
  contact: Pick<Contact, "phone" | "bsuid" | "consent_marketing" | "consent_utility" | "opted_out_at" | "last_inbound_at">;
  category: Category;
  origin: MessageOrigin;
  suppressed: boolean;
  recentMarketing: number;
  humanUntil?: string | null;
  now: Date;
}
export type SendVerdict = { ok: true } | { ok: false; reason: string; retryAt?: Date };

export const windowOpen = (lastInboundAt: string | null | undefined, now = new Date()) =>
  !!lastInboundAt && now.getTime() - new Date(lastInboundAt).getTime() < SERVICE_WINDOW_MS;

function localParts(date: Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), time: `${p.hour}:${p.minute}` };
}

export function insideSendWindow(c: SendCheck["company"], at: Date): boolean {
  const { day, time } = localParts(at, c.timezone);
  return c.send_days.includes(day) && time >= c.send_window_start.slice(0, 5) && time < c.send_window_end.slice(0, 5);
}

/** Próximo instante (passos de 15 min, até 8 dias) dentro da janela permitida. */
export function nextSendWindow(c: SendCheck["company"], from: Date): Date | null {
  for (let i = 1; i <= 8 * 96; i++) {
    const at = new Date(Math.floor(from.getTime() / 900_000) * 900_000 + i * 900_000);
    if (insideSendWindow(c, at)) return at;
  }
  return null;
}

export function checkSend(s: SendCheck): SendVerdict {
  const no = (reason: string, retryAt?: Date): SendVerdict => ({ ok: false, reason, retryAt });
  const { company, contact } = s;
  if (!s.globalEnabled) return no("Envios desligados no servidor (CONNECT_SENDING_ENABLED).");
  if (company.emergency_stop) return no("Parada de emergência ativa.");
  if (!company.sending_enabled) return no("Envios desativados para esta empresa.");
  if (!contact.phone && !contact.bsuid) return no("Contato sem telefone ou identificador.");
  if (company.test_mode && !company.test_recipients.includes(contact.phone ?? contact.bsuid ?? "")) return no("Modo de teste: destinatário fora da lista autorizada.");

  // Teste: só para os destinatários autorizados (mesmo fora do modo de teste); não exige consentimento.
  if (s.origin === "TEST") {
    return company.test_recipients.includes(contact.phone ?? contact.bsuid ?? "") ? { ok: true } : no("Teste só para números da lista autorizada.");
  }

  const open = windowOpen(contact.last_inbound_at, s.now);
  if ((s.origin === "AI" || s.origin === "AUTOMATION") && s.humanUntil && new Date(s.humanUntil) > s.now) return no("Atendimento humano em andamento.");
  // Supressão só não impede uma pessoa de responder quem acabou de escrever.
  if (s.suppressed && !(s.origin === "INBOX" && open)) return no("Contato na lista de supressão.");

  if (s.category === "SERVICE") return open ? { ok: true } : no("Fora da janela de 24 h: use um template aprovado.");
  if (s.category === "MARKETING") {
    if (contact.opted_out_at) return no("Contato descadastrado.");
    if (!contact.consent_marketing) return no("Sem autorização para marketing.");
    if (s.recentMarketing >= company.marketing_cap_count) return no("Limite de frequência de marketing atingido.");
  }
  if (s.category === "UTILITY" && !contact.consent_utility && !open) return no("Sem autorização para mensagens utilitárias.");
  if ((s.origin === "CAMPAIGN" || s.origin === "AUTOMATION") && s.category !== "AUTHENTICATION" && !insideSendWindow(company, s.now)) {
    return no("Fora do horário permitido.", nextSendWindow(company, s.now) ?? undefined);
  }
  return { ok: true };
}
