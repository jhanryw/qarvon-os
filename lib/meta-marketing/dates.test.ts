import { describe, expect, it } from "vitest";
import { dateInTimezone } from "@/lib/meta-marketing/dates";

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
