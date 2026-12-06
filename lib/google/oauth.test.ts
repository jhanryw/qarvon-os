// @vitest-environment node
//
// Cobre getPublicAppOrigin — a origem usada para montar redirecionamentos
// absolutos no callback OAuth (app/api/google/oauth/callback), nunca
// request.url/request.nextUrl.origin. Bug real encontrado em produção:
// atrás do proxy reverso do EasyPanel, o processo Next.js só vê o
// hostname interno do container (confirmado nos logs: redirecionamento
// para https://0.0.0.0:3000/...), nunca o domínio público.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { getPublicAppOrigin } = await import("@/lib/google/oauth");

const ORIGINAL_ENV = process.env.GOOGLE_OAUTH_REDIRECT_URI;

afterEach(() => {
  if (ORIGINAL_ENV === undefined) {
    delete process.env.GOOGLE_OAUTH_REDIRECT_URI;
  } else {
    process.env.GOOGLE_OAUTH_REDIRECT_URI = ORIGINAL_ENV;
  }
});

describe("getPublicAppOrigin", () => {
  it("deriva a origem pública a partir de GOOGLE_OAUTH_REDIRECT_URI, mesmo atrás de um hostname interno 0.0.0.0:3000", () => {
    // O hostname interno do container (0.0.0.0:3000, o que o Next.js vê
    // atrás do proxy do EasyPanel) nunca entra aqui — só a variável de
    // ambiente, que precisa ser o domínio público real cadastrado no
    // Google Cloud Console.
    process.env.GOOGLE_OAUTH_REDIRECT_URI = "https://os.qarvon.com/api/google/oauth/callback";

    expect(getPublicAppOrigin()).toBe("https://os.qarvon.com");
  });

  it("ignora path/query da variável de ambiente, devolvendo só protocolo+host", () => {
    process.env.GOOGLE_OAUTH_REDIRECT_URI = "https://os.qarvon.com:8443/api/google/oauth/callback?foo=bar";

    expect(getPublicAppOrigin()).toBe("https://os.qarvon.com:8443");
  });

  it("lança erro explícito quando GOOGLE_OAUTH_REDIRECT_URI não está configurada", () => {
    delete process.env.GOOGLE_OAUTH_REDIRECT_URI;

    expect(() => getPublicAppOrigin()).toThrow("GOOGLE_OAUTH_REDIRECT_URI não configurado");
  });
});
