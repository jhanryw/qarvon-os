// O nome do cookie de sessão (storageKey) que o SDK deriva por padrão é
// `sb-${primeiro-label-do-host}-auth-token` (supabase-js,
// SupabaseClient.ts, a partir da URL passada ao client). Se o servidor
// passasse a usar uma URL diferente da pública (SUPABASE_INTERNAL_URL,
// lib/supabase/internal-url.ts), esse nome derivado mudaria e o servidor
// deixaria de reconhecer o cookie de sessão que o navegador grava usando
// a URL pública — quebrando login/sessão silenciosamente.
//
// Por isso o nome do cookie é fixado explicitamente aqui, sempre a
// partir de NEXT_PUBLIC_SUPABASE_URL (nunca da URL interna), e usado
// tanto pelo cliente de navegador (lib/supabase/client.ts) quanto pelo
// servidor/middleware (lib/supabase/server.ts,
// lib/supabase/middleware.ts) — os dois lados concordam no mesmo nome
// independentemente de qual URL o servidor usa para a chamada HTTP em
// si. Sem "server-only": NEXT_PUBLIC_SUPABASE_URL é pública por design e
// este módulo precisa rodar tanto no navegador quanto no servidor.
export function getAuthCookieName(): string {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;
  return `sb-${host.split(".")[0]}-auth-token`;
}
