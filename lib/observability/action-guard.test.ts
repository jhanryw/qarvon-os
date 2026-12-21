import { describe, expect, it, vi } from "vitest";
import { guardAction } from "./action-guard";

describe("guardAction", () => {
  it("devolve o resultado normal sem alterá-lo", async () => {
    expect(await guardAction("x", async () => ({ status: "success" as const }))).toEqual({ status: "success" });
  });

  it("exceção inesperada vira erro com código de diagnóstico e detalhe só no log do servidor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await guardAction("salvar algo", async () => { throw new Error("coluna x não existe (segredo=abc)"); });
    expect(r).toMatchObject({ status: "error" });
    const { message, diagnosticId } = r as { message: string; diagnosticId: string };
    expect(diagnosticId).toMatch(/^[0-9A-F]{6}$/);
    expect(message).toContain(diagnosticId);
    expect(message).not.toContain("coluna x");
    expect(log.mock.calls.join(" ")).toContain(diagnosticId);
    log.mockRestore();
  });

  it("redirect/notFound do Next continuam propagando", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/x;307;" });
    await expect(guardAction("x", async () => { throw redirect; })).rejects.toBe(redirect);
  });
});
