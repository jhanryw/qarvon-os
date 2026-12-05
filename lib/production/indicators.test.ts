import { describe, expect, it } from "vitest";
import { computeProductionTaskIndicators } from "@/lib/production/indicators";

describe("computeProductionTaskIndicators", () => {
  it("counts a task in the final stage as completed, regardless of deadline", () => {
    const result = computeProductionTaskIndicators([
      { productionDeadline: "2000-01-01", isFinalStage: true },
    ]);
    expect(result).toEqual({ pending: 0, overdue: 0, completed: 1 });
  });

  it("counts a task with a past deadline, not in the final stage, as overdue", () => {
    const result = computeProductionTaskIndicators([
      { productionDeadline: "2000-01-01", isFinalStage: false },
    ]);
    expect(result).toEqual({ pending: 0, overdue: 1, completed: 0 });
  });

  it("counts a task with no deadline, not in the final stage, as pending", () => {
    const result = computeProductionTaskIndicators([{ productionDeadline: null, isFinalStage: false }]);
    expect(result).toEqual({ pending: 1, overdue: 0, completed: 0 });
  });

  it("counts a task with a future deadline as pending, not overdue", () => {
    const farFuture = "2999-01-01";
    const result = computeProductionTaskIndicators([
      { productionDeadline: farFuture, isFinalStage: false },
    ]);
    expect(result).toEqual({ pending: 1, overdue: 0, completed: 0 });
  });

  it("aggregates a mix of tasks correctly", () => {
    const result = computeProductionTaskIndicators([
      { productionDeadline: "2000-01-01", isFinalStage: true },
      { productionDeadline: "2000-01-01", isFinalStage: false },
      { productionDeadline: null, isFinalStage: false },
    ]);
    expect(result).toEqual({ pending: 1, overdue: 1, completed: 1 });
  });
});
