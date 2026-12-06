// @vitest-environment node
import { describe, expect, it, vi, afterEach } from "vitest";

describe("measurePerf (fase 4, frente C — instrumentação opcional)", () => {
  const originalEnv = process.env.PERFORMANCE_LOGGING_ENABLED;

  afterEach(() => {
    process.env.PERFORMANCE_LOGGING_ENABLED = originalEnv;
    vi.restoreAllMocks();
  });

  it("desativado por padrão: executa a função sem registrar nada", async () => {
    delete process.env.PERFORMANCE_LOGGING_ENABLED;
    vi.resetModules();
    const { measurePerf } = await import("@/lib/observability/performance-logging");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const result = await measurePerf("teste.op", async () => 42);

    expect(result).toBe(42);
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("ativado: registra duração e repassa o resultado normalmente", async () => {
    process.env.PERFORMANCE_LOGGING_ENABLED = "true";
    vi.resetModules();
    const { measurePerf } = await import("@/lib/observability/performance-logging");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const result = await measurePerf("teste.op", async () => "ok");

    expect(result).toBe("ok");
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0]).toContain("teste.op");
  });

  it("ativado e a função falha: relança o erro original e registra a falha", async () => {
    process.env.PERFORMANCE_LOGGING_ENABLED = "true";
    vi.resetModules();
    const { measurePerf } = await import("@/lib/observability/performance-logging");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(
      measurePerf("teste.falha", async () => {
        throw new Error("falhou de propósito");
      }),
    ).rejects.toThrow("falhou de propósito");
    expect(logSpy.mock.calls[0][0]).toContain("FAILED");
  });
});
