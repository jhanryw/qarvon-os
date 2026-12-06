import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";
import { getServerSupabaseUrl } from "@/lib/supabase/internal-url";
import { getAuthCookieName } from "@/lib/supabase/auth-cookie-name";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    getServerSupabaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Nome do cookie fixado a partir da URL pública (ver
      // lib/supabase/auth-cookie-name.ts) — getServerSupabaseUrl() pode
      // devolver SUPABASE_INTERNAL_URL, que teria um hostname diferente
      // e geraria um nome de cookie diferente do que o navegador usa.
      cookieOptions: { name: getAuthCookieName() },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Chamado a partir de um Server Component sem permissão de escrita.
            // O middleware cuida do refresh de sessão nesse caso.
          }
        },
      },
    },
  );
}
