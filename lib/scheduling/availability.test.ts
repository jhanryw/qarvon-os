import { describe, expect, it } from "vitest";
import { computeAvailableSlots } from "@/lib/scheduling/availability";

const SETTINGS = {
  timezone: "America/Sao_Paulo",
  weeklyHours: { "1": [["09:00", "12:00"]] as [string, string][] }, // só segunda, 9h-12h
  meetingDurationMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 0,
  maxDaysAhead: 14,
};

function nextMonday(from: Date): Date {
  const date = new Date(from);
  const day = date.getUTCDay();
  const diff = day === 1 ? 7 : ((8 - day) % 7) || 7;
  date.setUTCDate(date.getUTCDate() + diff);
  return date;
}

describe("computeAvailableSlots", () => {
  it("generates 30-minute slots within the configured window", () => {
    const now = new Date("2026-01-01T10:00:00Z"); // quinta-feira
    const slots = computeAvailableSlots(SETTINGS, [], now);

    const monday = nextMonday(now);
    const mondayKey = monday.toISOString().slice(0, 10);
    const firstMondaySlots = slots.filter((s) => s.startsAt.toISOString().startsWith(mondayKey));

    // 9h-12h = 3h = 6 slots de 30min, horário de Brasília (UTC-3) = 12h-15h UTC.
    expect(firstMondaySlots).toHaveLength(6);
    expect(firstMondaySlots[0].startsAt.toISOString()).toBe(`${mondayKey}T12:00:00.000Z`);
  });

  it("excludes slots that conflict with a busy interval", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const monday = nextMonday(now);
    const mondayKey = monday.toISOString().slice(0, 10);

    const busy = [{ start: new Date(`${mondayKey}T12:00:00Z`), end: new Date(`${mondayKey}T13:00:00Z`) }];
    const slots = computeAvailableSlots(SETTINGS, busy, now);
    const firstMondaySlots = slots.filter((s) => s.startsAt.toISOString().startsWith(mondayKey));

    // As 2 primeiras ocorrências (9h e 9h30 locais = 12h/12h30 UTC) ficam bloqueadas.
    expect(firstMondaySlots).toHaveLength(4);
    expect(firstMondaySlots[0].startsAt.toISOString()).toBe(`${mondayKey}T13:00:00.000Z`);
  });

  it("respects minimum notice by excluding slots too close to now", () => {
    const now = new Date("2026-01-05T11:50:00Z"); // segunda-feira, pouco antes das 9h locais
    const settingsWithNotice = { ...SETTINGS, minNoticeHours: 6 };
    const slots = computeAvailableSlots(settingsWithNotice, [], now);
    const mondayKey = "2026-01-05";
    const firstMondaySlots = slots.filter((s) => s.startsAt.toISOString().startsWith(mondayKey));

    // earliestStart = now + 6h = 17:50 UTC — só sobra o slot das 14:30-15:00 UTC em diante,
    // mas a janela termina às 15h UTC (12h locais), então nenhum slot sobra hoje.
    expect(firstMondaySlots).toHaveLength(0);
  });
});
