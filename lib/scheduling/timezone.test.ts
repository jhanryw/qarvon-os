import { describe, expect, it } from "vitest";
import { zonedTimeToUtc, utcToZonedParts } from "@/lib/scheduling/timezone";

describe("timezone conversion", () => {
  it("converts a local America/Sao_Paulo time to the correct UTC instant (UTC-3)", () => {
    const utc = zonedTimeToUtc(2026, 3, 10, 9, 0, "America/Sao_Paulo");
    expect(utc.toISOString()).toBe("2026-03-10T12:00:00.000Z");
  });

  it("round-trips utcToZonedParts against zonedTimeToUtc", () => {
    const utc = zonedTimeToUtc(2026, 6, 15, 14, 30, "America/Sao_Paulo");
    const parts = utcToZonedParts(utc, "America/Sao_Paulo");
    expect(parts).toMatchObject({ year: 2026, month: 6, day: 15, hour: 14, minute: 30 });
  });

  it("computes the correct weekday for a known date (2026-03-10 is a Tuesday)", () => {
    const utc = zonedTimeToUtc(2026, 3, 10, 9, 0, "America/Sao_Paulo");
    const parts = utcToZonedParts(utc, "America/Sao_Paulo");
    expect(parts.weekday).toBe(2);
  });
});
