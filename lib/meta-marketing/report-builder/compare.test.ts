import { describe, expect, it } from "vitest";
import { compareMetric } from "@/lib/meta-marketing/report-builder/compare";

describe("compareMetric", () => {
  it("classifies a cost increase (cpa) as a worsening (BAD), not automatically positive", () => {
    const result = compareMetric("cpa", 20, 10);
    expect(result.percentChange).toBe(100);
    expect(result.direction).toBe("BAD");
  });

  it("classifies a cost decrease (cpa) as an improvement (GOOD)", () => {
    const result = compareMetric("cpa", 5, 10);
    expect(result.direction).toBe("GOOD");
  });

  it("classifies a volume increase (purchases) as GOOD", () => {
    const result = compareMetric("purchases", 20, 10);
    expect(result.direction).toBe("GOOD");
  });

  it("classifies a volume decrease (purchases) as BAD", () => {
    const result = compareMetric("purchases", 5, 10);
    expect(result.direction).toBe("BAD");
  });

  it("never classifies spend direction — purely informational", () => {
    const increase = compareMetric("spend", 200, 100);
    const decrease = compareMetric("spend", 50, 100);
    expect(increase.direction).toBe("NEUTRAL");
    expect(decrease.direction).toBe("NEUTRAL");
  });

  it("handles division by zero (previous = 0) as indefinite, never a fake percentage", () => {
    const result = compareMetric("spend", 100, 0);
    expect(result.percentChange).toBeNull();
    expect(result.direction).toBe("NEUTRAL");
  });

  it("handles a period with no results (both null) without throwing", () => {
    const result = compareMetric("purchases", null, null);
    expect(result.percentChange).toBeNull();
    expect(result.absoluteChange).toBeNull();
  });
});
