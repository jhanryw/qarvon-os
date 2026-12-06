import "server-only";

// Auditoria de performance (fase 4, frente B): o Qarvon OS e o Supabase
// Qarvon self-hosted estão na mesma VPS/rede Docker. Sem esta variável,
// TODA chamada server-side (Server Components, Server Actions, Route
// Handlers, middleware, jobs) passa por NEXT_PUBLIC_SUPABASE_URL — ou
// seja, pelo domínio público, DNS, TLS e proxy reverso (Traefik/Kong
// externo), mesmo quando os dois containers estão a um salto de rede
// interna um do outro.
//
// SUPABASE_INTERNAL_URL é opcional e exclusivamente server-side (nunca
// prefixada com NEXT_PUBLIC_, nunca pode chegar ao bundle do navegador —
// "server-only" garante isso em build time; nenhum arquivo client-side
// importa este módulo). Quando ausente, comportamento atual preservado
// (cai para NEXT_PUBLIC_SUPABASE_URL).
//
// Deve apontar para o gateway Kong da instalação Supabase Qarvon pela
// rede Docker interna (nunca diretamente para o PostgreSQL ou para um
// serviço isolado que não reproduza autenticação/PostgREST/Storage do
// gateway) — o proprietário confirma o hostname/porta corretos
// manualmente (ver docs/PERFORMANCE.md, comandos de diagnóstico).
//
// Nunca usada pelo navegador: lib/supabase/client.ts continua usando
// NEXT_PUBLIC_SUPABASE_URL, sempre.
export function getServerSupabaseUrl(): string {
  return process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!;
}
