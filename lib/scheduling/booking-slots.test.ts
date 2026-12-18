import { describe, expect, it } from "vitest";
import { computeBookingSlots, type BookingRules } from "@/lib/scheduling/booking-slots";

const base: BookingRules = {
  timezone: "America/Sao_Paulo",
  weeklyHours: { "1": [["09:00", "12:00"], ["14:00", "16:00"]] }, // segunda, com intervalo de almoço
  durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeHours: 0, maxDaysAhead: 14, slotIntervalMinutes: 30,
  dailyLimit: null, exceptions: [],
};
const NOW = new Date("2027-01-01T10:00:00Z"); // sexta
const MONDAY = "2027-01-04";
const brt = (d: string, h: string) => new Date(`${d}T${h}:00-03:00`);

describe("computeBookingSlots", () => {
  it("respeita horários por dia, intervalo de almoço e fuso", () => {
    const slots = computeBookingSlots(base, [], [], NOW).filter((s) => s.startsAt < brt("2027-01-05", "00:00"));
    expect(slots).toHaveLength(6 + 4);
    expect(slots[0].startsAt.toISOString()).toBe(brt(MONDAY, "09:00").toISOString());
    expect(slots.some((s) => s.startsAt.getTime() === brt(MONDAY, "12:00").getTime())).toBe(false);
  });
  it("remove horários ocupados (OS/Google) sem exigir detalhes do compromisso", () => {
    const busy = [{ start: brt(MONDAY, "09:00"), end: brt(MONDAY, "10:00") }];
    const slots = computeBookingSlots(base, busy, [], NOW);
    expect(slots.find((s) => s.startsAt.getTime() === brt(MONDAY, "09:00").getTime())).toBeUndefined();
    expect(slots.find((s) => s.startsAt.getTime() === brt(MONDAY, "10:00").getTime())).toBeDefined();
  });
  it("aplica intervalo de segurança antes e depois", () => {
    const busy = [{ start: brt(MONDAY, "10:00"), end: brt(MONDAY, "10:30") }];
    const slots = computeBookingSlots({ ...base, bufferBeforeMinutes: 15, bufferAfterMinutes: 15 }, busy, [], NOW);
    const starts = slots.map((s) => s.startsAt.getTime());
    expect(starts).not.toContain(brt(MONDAY, "09:30").getTime());
    expect(starts).not.toContain(brt(MONDAY, "10:30").getTime());
    expect(starts).toContain(brt(MONDAY, "09:00").getTime());
    expect(starts).toContain(brt(MONDAY, "11:00").getTime());
  });
  it("antecedência mínima e limite de dias futuros", () => {
    const slots = computeBookingSlots({ ...base, minNoticeHours: 72, maxDaysAhead: 8 }, [], [], NOW);
    expect(slots.every((s) => s.startsAt.getTime() >= NOW.getTime() + 72 * 3_600_000)).toBe(true);
    expect(slots.every((s) => s.endsAt.getTime() <= NOW.getTime() + 8 * 86_400_000)).toBe(true);
  });
  it("datas bloqueadas, bloqueio parcial e exceção com horário próprio", () => {
    const full = computeBookingSlots({ ...base, exceptions: [{ kind: "BLOCK", on_date: MONDAY, start_time: null, end_time: null }] }, [], [], NOW);
    expect(full.filter((s) => s.startsAt.toISOString().startsWith("2027-01-04"))).toHaveLength(0);
    const partial = computeBookingSlots({ ...base, exceptions: [{ kind: "BLOCK", on_date: MONDAY, start_time: "09:00", end_time: "10:00" }] }, [], [], NOW);
    expect(partial.find((s) => s.startsAt.getTime() === brt(MONDAY, "09:30").getTime())).toBeUndefined();
    expect(partial.find((s) => s.startsAt.getTime() === brt(MONDAY, "10:00").getTime())).toBeDefined();
    const override = computeBookingSlots({ ...base, exceptions: [{ kind: "OVERRIDE", on_date: "2027-01-05", start_time: "08:00", end_time: "09:00" }] }, [], [], NOW);
    expect(override.filter((s) => s.startsAt.getTime() >= brt("2027-01-05", "00:00").getTime() && s.startsAt.getTime() < brt("2027-01-06", "00:00").getTime())).toHaveLength(2);
  });
  it("limite diário e intervalo entre horários apresentados", () => {
    const limited = computeBookingSlots({ ...base, dailyLimit: 1 }, [], [brt(MONDAY, "09:00")], NOW);
    expect(limited.filter((s) => s.startsAt.toISOString().startsWith("2027-01-04"))).toHaveLength(0);
    const hourly = computeBookingSlots({ ...base, slotIntervalMinutes: 60 }, [], [], NOW).filter((s) => s.startsAt < brt("2027-01-05", "00:00"));
    expect(hourly).toHaveLength(3 + 2);
  });
  it("o mesmo instante cai em dias locais diferentes conforme o fuso do tipo", () => {
    const tokyo = computeBookingSlots({ ...base, timezone: "Asia/Tokyo" }, [], [], NOW);
    expect(tokyo[0].startsAt.toISOString()).toBe("2027-01-04T00:00:00.000Z"); // 09:00 JST
  });
});
