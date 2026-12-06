import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // api/integrations/* e api/jobs/* nunca devem passar por aqui:
  // autenticam por Bearer token (lib/integrations/leads/auth.ts), não por
  // sessão Supabase — são chamados server-to-server (LP pública, cron do
  // EasyPanel) sem cookie nenhum. Sem essa exclusão, updateSession
  // redireciona qualquer request sem sessão para /login (307), e como o
  // método original é preservado nesse redirect, o resultado final é 405
  // na rota /login (que só aceita GET) — o chamador nunca alcança a
  // validação de Bearer token de verdade. Mesmo tratamento já dado a
  // api/health, por raciocínio idêntico.
  //
  // /agendar/* (link público de agendamento comercial — confirmar,
  // cancelar, reagendar) também nunca deve passar por aqui: não há
  // sessão Supabase nenhuma (o lead acessa só com o token na URL,
  // validado pelas RPCs anon get_public_booking_link_context/
  // cancel_appointment_by_token/reschedule_appointment_by_token) — sem
  // esta exclusão, updateSession redirecionaria todo visitante externo
  // para /login antes da página sequer renderizar. Bug real encontrado
  // na revisão de segurança da Etapa 5 (docs/DECISIONS.md #67).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/health|api/integrations|api/jobs|agendar|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
