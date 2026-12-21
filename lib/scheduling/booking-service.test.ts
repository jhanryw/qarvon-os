// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ rpc: vi.fn(), existing: null as null | Record<string, unknown>, conn: null as null | Record<string, unknown>, freebusy: vi.fn(), sync: vi.fn(), meta: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: h.rpc,
    from: (t: string) => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === "public_bookings" ? h.existing : null }) }), maybeSingle: async () => ({ data: t === "google_calendar_connections" ? h.conn : t === "appointments" ? { starts_at: "2027-01-04T12:00:00Z", ends_at: "2027-01-04T12:30:00Z", meet_link: null } : null }) }) }) }),
  }),
}));
vi.mock("@/lib/google/connection", () => ({ getValidGoogleAccessToken: async () => "tok" }));
vi.mock("@/lib/google/calendar", () => ({ getGoogleFreeBusy: h.freebusy }));
vi.mock("@/lib/scheduling/booking-sync", () => ({ syncBooking: h.sync }));
vi.mock("@/lib/public-forms/meta-capi", () => ({ dispatchFormMetaEvent: h.meta }));
vi.mock("@/lib/scheduling/tokens", () => ({ deriveManageToken: (t: string, k: string) => `m-${t}-${k}`, hashBookingToken: (t: string) => `h(${t})`, generateBookingToken: () => ({ token: "tk", hash: "h(tk)" }) }));

import { BookingError, createBooking, loadBusy, listSlots, type BookingTypePublic } from "@/lib/scheduling/booking-service";

// segunda-feira 09:00–12:00, Brasília
const TYPE: BookingTypePublic = {
  id: "T1", slug: "comercial", name: "Comercial", description: null, owner_profile_id: "O1", owner_name: "Ana", duration_minutes: 30, weekly_hours: { "1": [["09:00", "12:00"]] },
  buffer_before_minutes: 0, buffer_after_minutes: 0, min_notice_hours: 0, max_days_ahead: 14, slot_interval_minutes: 30, daily_limit: null, timezone: "America/Sao_Paulo",
  modality: "ONLINE", location: null, create_meet: true, exceptions: [],
};
const NOW = new Date("2027-01-01T10:00:00Z");
const MON_9 = "2027-01-04T12:00:00.000Z";
function mockRpc(opts: { busy?: Array<{ starts_at: string; ends_at: string; is_type_booking: boolean }>; booking?: unknown; bookError?: string } = {}) {
  h.rpc.mockImplementation(async (fn: string) => {
    if (fn === "get_booking_type_public") return { data: TYPE, error: null };
    if (fn === "get_booking_busy") return { data: opts.busy ?? [], error: null };
    if (fn === "create_public_booking") return opts.bookError ? { data: null, error: { message: opts.bookError } } : { data: opts.booking ?? { booking_id: "B1", lead_id: "L1", duplicate: false }, error: null };
    return { data: null, error: null };
  });
}
const input = { slug: "comercial", startsAt: MON_9, name: "Maria", email: "maria@x.com", idempotencyKey: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f" };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); h.rpc.mockReset(); h.existing = null; h.conn = null; h.freebusy.mockReset(); h.sync.mockReset(); h.meta.mockReset(); h.sync.mockResolvedValue({ status: "SYNCED", meetLink: null }); });

describe("disponibilidade", () => {
  it("compromissos do OS tiram o horário da lista; só intervalos são lidos", async () => {
    mockRpc({ busy: [{ starts_at: MON_9, ends_at: "2027-01-04T12:30:00.000Z", is_type_booking: false }] });
    const slots = await listSlots(TYPE, NOW);
    expect(slots.map((s) => s.startsAt)).not.toContain(MON_9);
    expect(slots.map((s) => s.startsAt)).toContain("2027-01-04T12:30:00.000Z");
  });
  it("ocupação do Google (freebusy) também remove horários", async () => {
    mockRpc(); h.conn = { calendar_id: "primary", revoked_at: null };
    h.freebusy.mockResolvedValue([{ start: MON_9, end: "2027-01-04T13:00:00.000Z" }]);
    const starts = (await listSlots(TYPE, NOW)).map((s) => s.startsAt);
    expect(starts).not.toContain(MON_9);
    expect(starts).not.toContain("2027-01-04T12:30:00.000Z");
  });
  it("Google indisponível com conexão ativa: NÃO oferece horários (erro explícito)", async () => {
    mockRpc(); h.conn = { calendar_id: "primary", revoked_at: null };
    h.freebusy.mockImplementation(async () => { throw new Error("503"); });
    await expect(listSlots(TYPE, NOW)).rejects.toMatchObject({ code: "AVAILABILITY_UNVERIFIABLE" });
  });
  it("conexão revogada também impede a oferta", async () => {
    mockRpc(); h.conn = { calendar_id: "primary", revoked_at: "2026-12-01T00:00:00Z" };
    await expect(loadBusy(TYPE, NOW, new Date(NOW.getTime() + 86_400_000))).rejects.toBeInstanceOf(BookingError);
  });
});

describe("createBooking", () => {
  it("revalida no servidor: horário que acabou de ser ocupado é recusado sem chamar a reserva", async () => {
    mockRpc({ busy: [{ starts_at: MON_9, ends_at: "2027-01-04T12:30:00.000Z", is_type_booking: false }] });
    await expect(createBooking(input, NOW)).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
    expect(h.rpc.mock.calls.some((c) => c[0] === "create_public_booking")).toBe(false);
  });
  it("horário fora da disponibilidade configurada é recusado", async () => {
    mockRpc();
    await expect(createBooking({ ...input, startsAt: "2027-01-04T18:00:00.000Z" }, NOW)).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
  });
  it("confirma, sincroniza com o Google e dispara Schedule só depois da reserva existir", async () => {
    mockRpc();
    const r = await createBooking({ ...input, linkToken: "a".repeat(64) }, NOW);
    expect(r).toMatchObject({ bookingId: "B1", sync: "SYNCED", duplicate: false });
    const call = h.rpc.mock.calls.find((c) => c[0] === "create_public_booking")![1];
    expect(call).toMatchObject({ p_slug: "comercial", p_idempotency_key: input.idempotencyKey, p_link_token_hash: `h(${"a".repeat(64)})`, p_manage_token_hash: `h(m-T1-${input.idempotencyKey})` });
    expect(h.sync).toHaveBeenCalledWith("B1");
    expect(h.meta).toHaveBeenCalledWith({ leadId: "L1", milestone: "SCHEDULED" });
  });
  it("retry/duplo clique com a mesma chave devolve a mesma reserva sem novo Schedule nem nova RPC", async () => {
    mockRpc(); h.existing = { id: "B1", sync_status: "SYNCED", appointment_id: "A1" };
    const r = await createBooking(input, NOW);
    expect(r).toMatchObject({ bookingId: "B1", duplicate: true, manageToken: `m-T1-${input.idempotencyKey}` });
    expect(h.rpc.mock.calls.some((c) => c[0] === "create_public_booking")).toBe(false);
    expect(h.meta).not.toHaveBeenCalled();
  });
  it("corrida: o banco recusa o horário (outra pessoa reservou antes) e nada é sincronizado nem enviado à Meta", async () => {
    mockRpc({ bookError: "QARVON_BOOKING_SLOT_UNAVAILABLE" });
    await expect(createBooking(input, NOW)).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
    expect(h.sync).not.toHaveBeenCalled();
    expect(h.meta).not.toHaveBeenCalled();
  });
  it("falha do Google: a reserva continua confirmada e o resultado é FAILED (sem prometer convite)", async () => {
    mockRpc(); h.sync.mockResolvedValue({ status: "FAILED", error: "x" });
    expect((await createBooking(input, NOW)).sync).toBe("FAILED");
  });
  it("Schedule significa reunião confirmada no OS: é enviado mesmo com Google FAILED, e a resposta continua dizendo FAILED (não prova convite)", async () => {
    mockRpc(); h.sync.mockResolvedValue({ status: "FAILED", error: "sem Google" });
    const r = await createBooking(input, NOW);
    expect(h.meta).toHaveBeenCalledWith({ leadId: "L1", milestone: "SCHEDULED" });
    expect(r.sync).toBe("FAILED");
  });
  it("Schedule da Meta falhando não derruba a confirmação", async () => {
    mockRpc(); h.meta.mockImplementation(async () => { throw new Error("capi"); });
    expect((await createBooking(input, NOW)).bookingId).toBe("B1");
  });
});
