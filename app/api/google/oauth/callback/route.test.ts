// @vitest-environment node
//
// Cobre dois bugs reais encontrados em produção:
// 1) proxy reverso do EasyPanel — o processo Next.js só vê o hostname
//    interno do container (ex. http://0.0.0.0:3000), nunca o domínio
//    público; redirecionar com base em request.url manda o navegador do
//    usuário para um endereço que não existe fora do container. Todo
//    redirecionamento (sucesso e erro) precisa usar getPublicAppOrigin()
//    (derivada de GOOGLE_OAUTH_REDIRECT_URI), nunca request.url.
// 2) falha da RPC upsert_google_calendar_connection (ex. pgcrypto não
//    resolvido em "extensions") precisa terminar em google_error=save_failed
//    sem vazar token/code/chave de cifragem no log.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { cookiesGet, cookiesStore } = vi.hoisted(() => {
  const cookiesGet = vi.fn();
  const cookiesStore = { get: cookiesGet };
  return { cookiesGet, cookiesStore };
});
vi.mock("next/headers", () => ({ cookies: vi.fn().mockResolvedValue(cookiesStore) }));

const { exchangeGoogleAuthCode, fetchGoogleUserEmail } = vi.hoisted(() => ({
  exchangeGoogleAuthCode: vi.fn(),
  fetchGoogleUserEmail: vi.fn(),
}));
vi.mock("@/lib/google/oauth", () => ({
  exchangeGoogleAuthCode,
  fetchGoogleUserEmail,
  getPublicAppOrigin: () => "https://os.qarvon.com",
  GOOGLE_CALENDAR_SCOPES: "calendar.events",
}));

const { GET } = await import("@/app/api/google/oauth/callback/route");

// O hostname interno que o Next.js enxerga atrás do proxy do EasyPanel —
// nenhum redirecionamento produzido pela rota deve conter este valor.
const INTERNAL_URL_BASE = "http://0.0.0.0:3000/api/google/oauth/callback";

function request(query: string): NextRequest {
  return new Request(`${INTERNAL_URL_BASE}${query}`) as unknown as NextRequest;
}

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ profile: { id: "profile-1" }, organizationId: "org-1" });
  createAdminClient.mockReset();
  cookiesGet.mockReset();
  exchangeGoogleAuthCode.mockReset();
  fetchGoogleUserEmail.mockReset();
  vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_KEY", "chave-de-teste-base64");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/google/oauth/callback — redirecionamento sempre para a origem pública", () => {
  it("redireciona erro do Google (?error=access_denied) para a origem pública, nunca para o hostname interno", async () => {
    const response = await GET(request("?error=access_denied"));

    expect(response.status).toBe(307);
    const location = response.headers.get("location")!;
    expect(location.startsWith("https://os.qarvon.com/")).toBe(true);
    expect(location).not.toContain("0.0.0.0");
    expect(new URL(location).searchParams.get("google_error")).toBe("access_denied");
  });

  it("redireciona state inválido/ausente para a origem pública com google_error=invalid_state", async () => {
    cookiesGet.mockReturnValue({ value: "state-esperado" });

    const response = await GET(request("?code=abc&state=state-diferente"));

    const location = response.headers.get("location")!;
    expect(location.startsWith("https://os.qarvon.com/")).toBe(true);
    expect(new URL(location).searchParams.get("google_error")).toBe("invalid_state");
  });

  it("redireciona server_misconfigured para a origem pública quando GOOGLE_TOKEN_ENCRYPTION_KEY não está configurada", async () => {
    vi.unstubAllEnvs();
    cookiesGet.mockReturnValue({ value: "state-123" });

    const response = await GET(request("?code=abc&state=state-123"));

    const location = response.headers.get("location")!;
    expect(location.startsWith("https://os.qarvon.com/")).toBe(true);
    expect(new URL(location).searchParams.get("google_error")).toBe("server_misconfigured");
  });

  it("redireciona exchange_failed para a origem pública quando a troca do code falha", async () => {
    cookiesGet.mockReturnValue({ value: "state-123" });
    exchangeGoogleAuthCode.mockRejectedValue(new Error("Falha ao obter token do Google (400): erro"));

    const response = await GET(request("?code=abc&state=state-123"));

    const location = response.headers.get("location")!;
    expect(location.startsWith("https://os.qarvon.com/")).toBe(true);
    expect(new URL(location).searchParams.get("google_error")).toBe("exchange_failed");
  });

  it("redireciona save_failed para a origem pública quando a RPC upsert_google_calendar_connection falha (ex.: pgcrypto não resolvido)", async () => {
    cookiesGet.mockReturnValue({ value: "state-123" });
    exchangeGoogleAuthCode.mockResolvedValue({
      access_token: "access-token-ficticio",
      refresh_token: "refresh-token-ficticio",
      scope: "calendar.events",
      expires_in: 3600,
      token_type: "Bearer",
    });
    fetchGoogleUserEmail.mockResolvedValue("usuario@exemplo.com");
    const rpc = vi.fn().mockResolvedValue({
      error: { message: 'function extensions.pgp_sym_encrypt(text, text) does not exist' },
    });
    createAdminClient.mockReturnValue({ rpc });

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET(request("?code=abc&state=state-123"));
    consoleErrorSpy.mockRestore();

    const location = response.headers.get("location")!;
    expect(location.startsWith("https://os.qarvon.com/")).toBe(true);
    expect(new URL(location).searchParams.get("google_error")).toBe("save_failed");

    // O log não deve conter o refresh_token, o code OAuth ou a chave de
    // cifragem em texto puro — só o necessário para diagnosticar.
    const loggedArgs = consoleErrorSpy.mock.calls.flat();
    const loggedText = JSON.stringify(loggedArgs);
    expect(loggedText).not.toContain("refresh-token-ficticio");
    expect(loggedText).not.toContain("chave-de-teste-base64");
  });

  it("persiste a conexão e redireciona para a origem pública com google_connected=1 quando tudo dá certo", async () => {
    cookiesGet.mockReturnValue({ value: "state-123" });
    exchangeGoogleAuthCode.mockResolvedValue({
      access_token: "access-token-ficticio",
      refresh_token: "refresh-token-ficticio",
      scope: "calendar.events",
      expires_in: 3600,
      token_type: "Bearer",
    });
    fetchGoogleUserEmail.mockResolvedValue("usuario@exemplo.com");
    const rpc = vi.fn().mockResolvedValue({ error: null });
    createAdminClient.mockReturnValue({ rpc });

    const response = await GET(request("?code=abc&state=state-123"));

    expect(rpc).toHaveBeenCalledWith("upsert_google_calendar_connection", {
      p_profile_id: "profile-1",
      p_organization_id: "org-1",
      p_google_email: "usuario@exemplo.com",
      p_scope: "calendar.events",
      p_refresh_token: "refresh-token-ficticio",
      p_encryption_key: "chave-de-teste-base64",
    });

    const location = response.headers.get("location")!;
    expect(location).toBe("https://os.qarvon.com/configuracoes/agenda?google_connected=1");
    // Cookie de proteção anti-CSRF (state) é expirado depois do sucesso
    // (NextResponse.cookies.delete seta Max-Age/expires no passado, não
    // remove o header — comportamento normal do Next.js).
    expect(response.cookies.get("google_oauth_state")?.value).toBe("");
  });
});
