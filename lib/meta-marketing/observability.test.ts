import { describe, expect, it } from "vitest";
import { classifyMetaMarketingDbError, sanitizeLogMessage } from "@/lib/meta-marketing/observability";

describe("sanitizeLogMessage", () => {
  it("redige tokens longos da Meta (EAA...)", () => {
    const raw = "falha ao chamar a API com token EAAGm0PX4ZBhsBAbcdEFGhijKLMNOpqrSTUVwxyz1234567890";
    expect(sanitizeLogMessage(raw)).not.toContain("EAAGm0PX4ZBhsBAbcdEFGhijKLMNOpqrSTUVwxyz1234567890");
    expect(sanitizeLogMessage(raw)).toContain("[REDACTED_META_TOKEN]");
  });

  it("redige access_token em query string", () => {
    const raw = "GET /v24.0/act_123?access_token=EAAsecretvalue&fields=id";
    expect(sanitizeLogMessage(raw)).toBe("GET /v24.0/act_123?access_token=[REDACTED]&fields=id");
  });

  it("redige headers Bearer", () => {
    expect(sanitizeLogMessage("Authorization: Bearer abc.def-ghi_123")).toBe(
      "Authorization: Bearer [REDACTED]",
    );
  });

  it("redige parâmetros p_access_token/p_encryption_key de erros de RPC", () => {
    const raw = "upsert_meta_marketing_integration(p_access_token=EAAtoken, p_encryption_key=abc123)";
    const sanitized = sanitizeLogMessage(raw);
    expect(sanitized).not.toContain("EAAtoken");
    expect(sanitized).not.toContain("abc123");
  });
});

describe("classifyMetaMarketingDbError", () => {
  it("classifica 42883 (função pgcrypto ausente) como ENCRYPTION_ERROR", () => {
    const result = classifyMetaMarketingDbError({
      code: "42883",
      message: "function public.pgp_sym_encrypt(text, text) does not exist",
    });
    expect(result).toMatchObject({ code: "ENCRYPTION_ERROR", category: "encryption", pgCode: "42883" });
  });

  it("classifica chave de decrypt errada como ENCRYPTION_ERROR", () => {
    const result = classifyMetaMarketingDbError({ code: null, message: "Wrong key or corrupt data" });
    expect(result).toMatchObject({ code: "ENCRYPTION_ERROR", category: "encryption" });
  });

  it("classifica QARVON_NO_ACCESS como NO_ACCESS/authorization", () => {
    const result = classifyMetaMarketingDbError({ code: null, message: "QARVON_NO_ACCESS" });
    expect(result).toMatchObject({ code: "NO_ACCESS", category: "authorization" });
  });

  it("classifica RPC ausente (PGRST202) como CONFIGURATION_ERROR", () => {
    const result = classifyMetaMarketingDbError({ code: "PGRST202", message: "function not found" });
    expect(result).toMatchObject({ code: "CONFIGURATION_ERROR", category: "configuration" });
  });

  it("classifica erro desconhecido como DATABASE_ERROR/persistence (fallback seguro)", () => {
    const result = classifyMetaMarketingDbError({ code: "XX000", message: "algo inesperado" });
    expect(result).toMatchObject({ code: "DATABASE_ERROR", category: "persistence" });
  });
});
