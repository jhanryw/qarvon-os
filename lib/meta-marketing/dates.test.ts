import { describe, expect, it } from "vitest";
import { addDays, dateInTimezone, resolvePeriodPreset } from "@/lib/meta-marketing/dates";

describe("dateInTimezone", () => {
  it("usa o dia local do fuso informado, não o UTC, perto da virada do dia", () => {
    // 02:30 UTC == 23:30 do dia anterior em America/Sao_Paulo (UTC-3).
    const instant = new Date("2026-03-10T02:30:00Z");
    expect(dateInTimezone("America/Sao_Paulo", instant)).toBe("2026-03-09");
    expect(dateInTimezone("UTC", instant)).toBe("2026-03-10");
  });

  it("usa o instante atual quando nenhum é informado", () => {
    expect(dateInTimezone("UTC")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("addDays", () => {
  it("adds/subtracts days without DST drift (pure UTC)", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("resolvePeriodPreset", () => {
  it("PREVIOUS_WEEK resolves to the full Monday-Sunday before this week, from a Wednesday", () => {
    // 2026-12-09 é uma quarta-feira.
    const result = resolvePeriodPreset("PREVIOUS_WEEK", "2026-12-09");
    expect(result).toEqual({ since: "2026-11-30", until: "2026-12-06" });
  });

  it("PREVIOUS_WEEK resolves correctly from a Sunday", () => {
    // 2026-12-06 é um domingo.
    const result = resolvePeriodPreset("PREVIOUS_WEEK", "2026-12-06");
    expect(result).toEqual({ since: "2026-11-23", until: "2026-11-29" });
  });

  it("CURRENT_MONTH resolves to the 1st of the month through today", () => {
    const result = resolvePeriodPreset("CURRENT_MONTH", "2026-12-09");
    expect(result).toEqual({ since: "2026-12-01", until: "2026-12-09" });
  });

  it("PREVIOUS_MONTH resolves to the full previous calendar month", () => {
    const result = resolvePeriodPreset("PREVIOUS_MONTH", "2026-12-09");
    expect(result).toEqual({ since: "2026-11-01", until: "2026-11-30" });
  });

  it("PREVIOUS_MONTH handles January correctly (crosses year boundary)", () => {
    const result = resolvePeriodPreset("PREVIOUS_MONTH", "2026-01-15");
    expect(result).toEqual({ since: "2025-12-01", until: "2025-12-31" });
  });

  it("CUSTOM uses the provided range, falling back to the last 7 days when omitted", () => {
    const withCustom = resolvePeriodPreset("CUSTOM", "2026-12-09", { since: "2026-01-01", until: "2026-01-10" });
    expect(withCustom).toEqual({ since: "2026-01-01", until: "2026-01-10" });

    const withoutCustom = resolvePeriodPreset("CUSTOM", "2026-12-09");
    expect(withoutCustom).toEqual({ since: "2026-12-03", until: "2026-12-09" });
  });
});
