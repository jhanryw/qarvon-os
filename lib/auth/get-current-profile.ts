import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { measurePerf } from "@/lib/observability/performance-logging";
import type { Database } from "@/types/database";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Organization = Database["public"]["Tables"]["organizations"]["Row"];

export type CurrentUser =
  | { status: "unauthenticated" }
  | { status: "no-profile" }
  | { status: "inactive"; profile: Profile }
  | { status: "authorized"; profile: Profile; organization: Organization };

// Único ponto que resolve "quem é o usuário e a qual organização pertence".
// Uma conta criada no Auth sem profile vinculado explicitamente não tem acesso:
// o vínculo é um passo administrativo separado (ver supabase/BOOTSTRAP.md).
//
// Envolvido em React cache(): dezenas de call sites (layout + cada módulo de
// queries via getTenantContext) chamam esta função dentro da mesma requisição.
// Sem memoização, cada chamada repetia auth.getUser() + SELECT profiles +
// SELECT organizations — ex.: o dashboard gerencial sozinho disparava essa
// sequência mais de 10x por carregamento. cache() do React deduplica por
// requisição (mesmo padrão recomendado pelo Next.js para Supabase SSR); não
// sobrevive entre requisições, então nunca mistura dados de usuários/sessões
// diferentes.
// measurePerf (fase 4, frente C): mede autenticação + resolução de
// profile/organização quando PERFORMANCE_LOGGING_ENABLED=true; sem
// custo quando desligado (measurePerf chama a função direto). Não mede
// o cache() do React em si (cache() não é medido — não existe "duração"
// de um cache hit) — serve para confirmar quanto tempo a resolução
// REAL (cache miss, primeira chamada da requisição) está levando.
export const getCurrentUser = cache(async function getCurrentUser(): Promise<CurrentUser> {
  return measurePerf("auth.getCurrentUser", async () => getCurrentUserUncached());
});

async function getCurrentUserUncached(): Promise<CurrentUser> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "unauthenticated" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  // Erro real (ex.: tabela inexistente, falha de conexão) não é a mesma
  // coisa que "sem profile" — tratá-los igual mascararia um problema de
  // infraestrutura como se fosse só conta não vinculada.
  if (profileError) {
    throw new Error(`Falha ao consultar profiles: ${profileError.message}`);
  }

  if (!profile) {
    return { status: "no-profile" };
  }

  if (!profile.active) {
    return { status: "inactive", profile };
  }

  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", profile.organization_id)
    .single();

  if (organizationError || !organization) {
    throw new Error(
      `Falha ao consultar organization do profile: ${organizationError?.message ?? "não encontrada"}`,
    );
  }

  return { status: "authorized", profile, organization };
}
