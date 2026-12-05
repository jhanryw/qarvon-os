import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeGoogleAuthCode, fetchGoogleUserEmail, GOOGLE_CALENDAR_SCOPES } from "@/lib/google/oauth";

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

function redirectWithError(request: NextRequest, reason: string): NextResponse {
  const url = new URL("/configuracoes/agenda", request.url);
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
    return redirectWithError(request, error);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_oauth_state")?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError(request, "invalid_state");
  }

  const encryptionKey = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    console.error("google oauth callback: GOOGLE_TOKEN_ENCRYPTION_KEY não configurado");
    return redirectWithError(request, "server_misconfigured");
  }

  try {
    const tokenResponse = await exchangeGoogleAuthCode(code);
    if (!tokenResponse.refresh_token) {
      // Google não devolve refresh_token numa segunda autorização sem
      // prompt=consent — buildGoogleAuthUrl já força prompt=consent, então
      // isso só deveria acontecer por uma mudança de comportamento do
      // próprio Google; tratado como erro explícito em vez de salvar uma
      // conexão sem forma de renovar o access_token.
      return redirectWithError(request, "missing_refresh_token");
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
      console.error("google oauth callback: falha ao salvar conexão", rpcError);
      return redirectWithError(request, "save_failed");
    }
  } catch (err) {
    console.error("google oauth callback: falha ao trocar code por token", err);
    return redirectWithError(request, "exchange_failed");
  }

  const response = NextResponse.redirect(new URL("/configuracoes/agenda?google_connected=1", request.url));
  response.cookies.delete("google_oauth_state");
  return response;
}
