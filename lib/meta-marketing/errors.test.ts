import { describe, expect, it } from "vitest";
import { MetaApiError, isAuthError, isRateLimitError, isRetryableMetaError, toAppError } from "@/lib/meta-marketing/errors";

function err(httpStatus: number, code?: number, message = "erro", type?: string) {
  return new MetaApiError(httpStatus, { message, code, type }, "fallback");
}

describe("isRetryableMetaError", () => {
  it.each([4, 17, 32, 613, 80000, 80008])("código de rate limit %d é retentável", (code) => {
    expect(isRetryableMetaError(err(400, code))).toBe(true);
  });

  it("código 2 (OAuth transitório) é retentável", () => {
    expect(isRetryableMetaError(err(400, 2))).toBe(true);
  });

  it("código 104 (connection reset) é retentável", () => {
    expect(isRetryableMetaError(err(400, 104))).toBe(true);
  });

  it.each([500, 502, 503, 504])("HTTP %d é retentável mesmo sem graphError", (status) => {
    expect(isRetryableMetaError(new MetaApiError(status, null, "fallback"))).toBe(true);
  });

  it("código 190 (token inválido) NUNCA é retentável", () => {
    expect(isRetryableMetaError(err(401, 190))).toBe(false);
  });

  it("erro de validação comum (400 sem código conhecido) não é retentável", () => {
    expect(isRetryableMetaError(err(400, 100))).toBe(false);
  });
});

describe("isRateLimitError / isAuthError", () => {
  it("identifica rate limit só pelos códigos documentados", () => {
    expect(isRateLimitError(err(400, 17))).toBe(true);
    expect(isRateLimitError(err(400, 190))).toBe(false);
  });

  it("identifica erro de auth por código 190 ou type OAuthException", () => {
    expect(isAuthError(err(401, 190))).toBe(true);
    expect(isAuthError(err(401, undefined, "token expired", "OAuthException"))).toBe(true);
    expect(isAuthError(err(400, 100))).toBe(false);
  });
});

describe("toAppError", () => {
  it("token inválido vira META_AUTH_ERROR", () => {
    expect(toAppError(err(401, 190), "x").code).toBe("META_AUTH_ERROR");
  });

  it("mensagem de permissão vira META_PERMISSION_ERROR", () => {
    expect(toAppError(err(403, 100, "(#100) Missing permissions"), "x").code).toBe("META_PERMISSION_ERROR");
  });

  it("rate limit vira META_RATE_LIMITED", () => {
    expect(toAppError(err(400, 17), "x").code).toBe("META_RATE_LIMITED");
  });

  it("erro genérico vira META_API_ERROR", () => {
    expect(toAppError(err(400, 100), "x").code).toBe("META_API_ERROR");
  });

  it("AbortError (timeout) vira META_API_ERROR com mensagem de timeout", () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    const result = toAppError(abort, "x");
    expect(result.code).toBe("META_API_ERROR");
    expect(result.message).toContain("Tempo limite");
  });

  it("erro desconhecido usa a mensagem de fallback", () => {
    expect(toAppError(new Error("boom"), "mensagem de fallback").message).toBe("mensagem de fallback");
  });

  // Regressão desta auditoria: antes, toAppError nunca gerava
  // correlationId nem registrava log estruturado — qualquer erro vindo
  // diretamente da Meta API (ao contrário dos erros de RPC/Supabase, que
  // já passavam por classifyMetaMarketingDbError) chegava à UI sem
  // nenhuma referência para cruzar com os logs do servidor (etapa 2 do
  // pedido do proprietário).
  it("sempre anexa um correlationId, mesmo para erro desconhecido", () => {
    expect(toAppError(new Error("boom"), "x").correlationId).toBeTruthy();
    expect(toAppError(err(401, 190), "x").correlationId).toBeTruthy();
  });

  it("conta/objeto inacessível (HTTP 404) vira META_API_ERROR com mensagem específica", () => {
    const result = toAppError(err(404, undefined, "Unsupported get request."), "x");
    expect(result.code).toBe("META_API_ERROR");
    expect(result.message).toContain("não encontrado ou não acessível");
  });
});
