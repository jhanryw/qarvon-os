import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "@/lib/concurrency";

describe("mapWithConcurrency", () => {
  it("nunca executa mais que `limit` itens simultaneamente", async () => {
    let active = 0;
    let maxActive = 0;
    const items = Array.from({ length: 6 }, (_, i) => i);

    await mapWithConcurrency(items, 2, async (item) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return item * 2;
    });

    expect(maxActive).toBeLessThanOrEqual(2);
  });

  it("preserva a ordem dos resultados, mesmo com duração variável", async () => {
    const items = [30, 5, 15];
    const results = await mapWithConcurrency(items, 2, async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return ms;
    });
    expect(results).toEqual([30, 5, 15]);
  });

  it("isola falhas por item quando a função chamadora captura o próprio erro", async () => {
    const items = [1, 2, 3];
    const results = await mapWithConcurrency(items, 2, async (item) => {
      if (item === 2) {
        try {
          throw new Error("falha no item 2");
        } catch {
          return "FAILED";
        }
      }
      return "OK";
    });
    expect(results).toEqual(["OK", "FAILED", "OK"]);
  });

  it("lista vazia não executa nada", async () => {
    const results = await mapWithConcurrency([], 2, async () => "nunca chamado");
    expect(results).toEqual([]);
  });
});
