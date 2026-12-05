import "server-only";

// Envio de e-mail transacional (confirmação/cancelamento/reagendamento de
// agendamento público, docs/specs/06-scheduling.md). Nenhum provedor de
// e-mail foi decidido/contratado ainda — decisão pendente, registrada em
// docs/DECISIONS.md e docs/PROGRESS.md: não inventamos uma integração
// funcionando sem credenciais reais (CLAUDE.md §1/§5).
//
// Interface pronta para um provedor via HTTP (ex.: Resend — API simples
// via fetch, sem SDK, mesmo padrão de cliente HTTP próprio já usado para
// Meta/Google) assim que RESEND_API_KEY existir. Até lá, SCHEDULING_EMAIL_FROM
// ausente faz esta função só logar o conteúdo (nunca falha o fluxo de
// agendamento por causa disso — mesmo princípio de resiliência de
// syncAppointmentToGoogle: a reunião já está confirmada no Qarvon OS
// independente do e-mail sair).
export interface BookingEmailInput {
  to: string | null;
  subject: string;
  bodyText: string;
}

export async function sendBookingEmail(input: BookingEmailInput): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.SCHEDULING_EMAIL_FROM;

  if (!input.to) {
    console.warn("sendBookingEmail: lead sem e-mail cadastrado, confirmação não enviada", {
      subject: input.subject,
    });
    return;
  }

  if (!apiKey || !from) {
    // Nunca o corpo do e-mail aqui: bodyText inclui o link de
    // cancelamento/reagendamento com o token de ação em texto puro
    // (lib/scheduling/public-booking.ts) — um bearer token para cancelar/
    // reagendar o compromisso de outra pessoa. "to" (e-mail do lead) só é
    // registrado como presença, nunca o endereço completo.
    console.warn(
      "sendBookingEmail: RESEND_API_KEY/SCHEDULING_EMAIL_FROM não configurados — e-mail não enviado (provedor ainda não contratado, ver docs/PROGRESS.md)",
      { hasRecipient: true, subject: input.subject },
    );
    return;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: input.to, subject: input.subject, text: input.bodyText }),
    });
    if (!response.ok) {
      // Corpo da resposta de erro do Resend nunca inclui o payload
      // enviado (só a mensagem de erro do próprio provedor), mas
      // registramos só o necessário para diagnóstico — nunca bodyText.
      console.error("sendBookingEmail: provedor de e-mail retornou erro", {
        status: response.status,
        subject: input.subject,
      });
    }
  } catch (error) {
    console.error("sendBookingEmail: falha ao enviar e-mail", { subject: input.subject, error });
  }
}
