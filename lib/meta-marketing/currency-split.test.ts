import { describe, expect, it } from "vitest";
import { consolidateConversationsByCurrency } from "@/lib/meta-marketing/conversations";
import type { ResultUnit } from "@/lib/meta-marketing/results";

const conv = (spend: number, n: number): ResultUnit => ({
  resolution: { status: "MAPPED", kind: "CONVERSATIONS" },
  metrics: { spend, conversationsStarted: n, leads: null, purchases: null },
});

describe("contas com moedas diferentes", () => {
  it("consolida por moeda, nunca um custo único entre moedas", () => {
    const result = consolidateConversationsByCurrency([
      { currency: "USD", current: conv(100, 50), previous: conv(100, 25) },
      { currency: "BRL", current: conv(600, 150), previous: conv(400, 100) },
      { currency: "BRL", current: conv(400, 100), previous: conv(600, 100) },
    ]);
    expect(result.map((r) => r.currency)).toEqual(["BRL", "USD"]);
    expect(result[0].current.costPerResult).toBe(4); // 1000/250
    expect(result[0].previous.costPerResult).toBe(5); // 1000/200
    expect(result[0].comparison.costChange).toBeCloseTo(-20, 6);
    expect(result[1].current.costPerResult).toBe(2);
  });
});
