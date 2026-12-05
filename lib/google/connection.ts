import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshGoogleAccessToken, GoogleAuthError } from "@/lib/google/oauth";
import { AppError } from "@/lib/errors";

interface GoogleRpcClient {
  rpc(
    fn: "get_google_refresh_token",
    args: { p_profile_id: string; p_encryption_key: string },
  ): Promise<{ data: string | null; error: unknown }>;
  rpc(
    fn: "mark_google_calendar_auth_error",
    args: { p_profile_id: string },
  ): Promise<{ data: unknown; error: unknown }>;
}

function requireEncryptionKey(): string {
  const key = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!key) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY não configurado");
  return key;
}

// Obtém um access_token válido para o profile a partir do refresh_token
// cifrado — nunca cacheado (ver nota na migration de criação da tabela).
// Em caso de invalid_grant (usuário revogou o acesso do lado do Google),
// marca a conexão com erro (mark_google_calendar_auth_error) e lança
// GOOGLE_NOT_CONNECTED, para a UI oferecer "reconectar" em vez de um erro
// genérico.
export async function getValidGoogleAccessToken(profileId: string): Promise<string> {
  const admin = createAdminClient() as unknown as GoogleRpcClient;
  const { data: refreshToken, error } = await admin.rpc("get_google_refresh_token", {
    p_profile_id: profileId,
    p_encryption_key: requireEncryptionKey(),
  });

  if (error || !refreshToken) {
    throw new AppError("GOOGLE_NOT_CONNECTED", "Este usuário não conectou o Google Calendar.");
  }

  try {
    return await refreshGoogleAccessToken(refreshToken);
  } catch (err) {
    if (err instanceof GoogleAuthError && err.isInvalidGrant) {
      await admin.rpc("mark_google_calendar_auth_error", { p_profile_id: profileId });
      throw new AppError(
        "GOOGLE_NOT_CONNECTED",
        "A autorização do Google Calendar foi revogada. Reconecte a conta.",
        err,
      );
    }
    throw err;
  }
}
