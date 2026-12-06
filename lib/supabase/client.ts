import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { getAuthCookieName } from "@/lib/supabase/auth-cookie-name";

// Sempre a URL pública (NEXT_PUBLIC_SUPABASE_URL) — nunca
// SUPABASE_INTERNAL_URL, que não é alcançável fora da rede Docker e
// nunca deve chegar ao bundle do navegador (lib/supabase/internal-url.ts
// é "server-only" justamente para impedir isso). Nome do cookie fixado
// explicitamente para concordar com o servidor mesmo que o servidor
// passe a usar uma URL diferente para a chamada HTTP (ver
// lib/supabase/auth-cookie-name.ts).
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookieOptions: { name: getAuthCookieName() } },
  );
}
