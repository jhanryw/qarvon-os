import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  exchangeGoogleAuthCode,
  fetchGoogleUserEmail,
  getPublicAppOrigin,
  GOOGLE_CALENDAR_SCOPES,
} from "@/lib/google/oauth";

interface GoogleConnectionRpcClient {
  rpc(
    fn: "upsert_google_calendar_connection",
    args: {
      p_profile_id: string;
      p_organization_id: string;
      p_google_email: string | null;
      p_scope: string;
      p_refresh_token: string;
      p_encryption_key: string;
    },
  ): Promise<{ error: unknown }>;
}

// Nunca usa request.url/request.nextUrl.origin aqui: atrás do proxy
// reverso do EasyPanel, o processo Next.js só vê o hostname interno do
// container (ex. 0.0.0.0:3000), nunca o domínio público — redirecionar
// com base nisso manda o navegador do usuário para um endereço que não
// existe fora do container. getPublicAppOrigin() deriva a origem
// pública de GOOGLE_OAUTH_REDIRECT_URI, a única variável já configurada
// e verificada (precisa bater com o Google Cloud Console) — nunca do
// header Host/X-Forwarded-Host, que o cliente controla.
function redirectWithError(reason: string): NextResponse {
  const url = new URL("/configuracoes/agenda", getPublicAppOrigin());
  url.searchParams.set("google_error", reason);
  return NextResponse.redirect(url);
}

// Callback do OAuth do Google — troca o `code` por um refresh_token e
// persiste a conexão (cifrada) via upsert_google_calendar_connection,
// sempre com createAdminClient (RLS bloqueia a tabela de segredos para
// qualquer client comum, mesmo padrão da Meta).
export async function GET(request: NextRequest) {
  const { profile, organizationId } = await getTenantContext();

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return redirectWithError(error);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_oauth_state")?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError("invalid_state");
  }

  const encryptionKey = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    console.error("google oauth callback: GOOGLE_TOKEN_ENCRYPTION_KEY não configurado");
    return redirectWithError("server_misconfigured");
  }

  try {
    const tokenResponse = await exchangeGoogleAuthCode(code);
    if (!tokenResponse.refresh_token) {
      // Google não devolve refresh_token numa segunda autorização sem
      // prompt=consent — buildGoogleAuthUrl já força prompt=consent, então
      // isso só deveria acontecer por uma mudança de comportamento do
      // próprio Google; tratado como erro explícito em vez de salvar uma
      // conexão sem forma de renovar o access_token.
      return redirectWithError("missing_refresh_token");
    }

    const email = await fetchGoogleUserEmail(tokenResponse.access_token);

    const admin = createAdminClient() as unknown as GoogleConnectionRpcClient;
    const { error: rpcError } = await admin.rpc("upsert_google_calendar_connection", {
      p_profile_id: profile.id,
      p_organization_id: organizationId,
      p_google_email: email,
      p_scope: tokenResponse.scope ?? GOOGLE_CALENDAR_SCOPES,
      p_refresh_token: tokenResponse.refresh_token,
      p_encryption_key: encryptionKey,
    });

    if (rpcError) {
      // Log estruturado e seguro: só o necessário para diagnosticar qual
      // RPC falhou e por quê (código/mensagem do Postgres), nunca o
      // refresh_token, o code OAuth ou a chave de cifragem — nenhum dos
      // três entra neste objeto.
      console.error("google oauth callback: falha ao salvar conexão", {
        rpc: "upsert_google_calendar_connection",
        organizationId,
        profileId: profile.id,
        error: rpcError,
      });
      return redirectWithError("save_failed");
    }
  } catch (err) {
    console.error("google oauth callback: falha ao trocar code por token", {
      organizationId,
      profileId: profile.id,
      message: err instanceof Error ? err.message : "erro desconhecido",
    });
    return redirectWithError("exchange_failed");
  }

  const response = NextResponse.redirect(new URL("/configuracoes/agenda?google_connected=1", getPublicAppOrigin()));
  response.cookies.delete("google_oauth_state");
  return response;
}
