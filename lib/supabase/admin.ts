import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getServerSupabaseUrl } from "@/lib/supabase/internal-url";

// Cliente com service role: contorna RLS. Uso restrito a operações
// administrativas server-only (ex.: bootstrap de vínculo de profile).
// Nunca importar a partir de código que roda no browser. Sem cookies
// (persistSession: false) — não há risco de nome de cookie divergente
// ao usar SUPABASE_INTERNAL_URL aqui (diferente de server.ts/
// middleware.ts, que usam sessão via cookie).
export function createAdminClient() {
  return createSupabaseClient<Database>(
    getServerSupabaseUrl(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}
