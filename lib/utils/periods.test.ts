import { describe, expect, it } from "vitest";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { firstDayOfMonth, localDateOf, periodFromPreset, utcBounds } from "@/lib/utils/periods";

const TZ = "America/Fortaleza"; // UTC-3, sem horário de verão

describe("B08 — períodos no timezone da organização", () => {
  it.each([
    ["virada de dia", "2026-03-11T02:30:00Z", "2026-03-10"],
    ["virada de mês", "2026-04-01T01:00:00Z", "2026-03-31"],
    ["virada de ano", "2027-01-01T02:59:59Z", "2026-12-31"],
    ["primeiro instante do ano", "2027-01-01T03:00:00Z", "2027-01-01"],
  ])("%s", (_label, instant, expected) => {
    expect(dateInTimezone(TZ, new Date(instant))).toBe(expected);
    expect(localDateOf(instant, TZ)).toBe(expected);
  });

  it("limites de um mês cobrem os dias locais inteiros", () => {
    expect(utcBounds("2026-12-01", "2026-12-31", TZ)).toEqual({
      fromIso: "2026-12-01T03:00:00.000Z",
      toIso: "2027-01-01T02:59:59.999Z",
    });
  });

  it("presets atravessam mês e ano", () => {
    expect(periodFromPreset("7", "2027-01-03")).toEqual({ from: "2026-12-27", to: "2027-01-03" });
    expect(periodFromPreset("today", "2026-03-01")).toEqual({ from: "2026-03-01", to: "2026-03-01" });
    expect(periodFromPreset("custom", "2026-03-01", "", "2026-02-10")).toEqual({ from: "2026-03-01", to: "2026-02-10" });
    expect(firstDayOfMonth("2026-12-31")).toBe("2026-12-01");
  });
});
