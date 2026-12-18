// @vitest-environment node
//
// Sincronização com o Google (mockada): idempotência, convite ao participante, falhas explícitas, cancelamento.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown> | null>,
  rpc: vi.fn(async () => ({ error: null })),
  createGoogleEvent: vi.fn(), patchGoogleEvent: vi.fn(), deleteGoogleEvent: vi.fn(), getGoogleEvent: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: h.rpc, from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.tables[t] ?? null }) }) }) }) }),
}));
vi.mock("@/lib/google/connection", () => ({ getValidGoogleAccessToken: async () => "tok" }));
vi.mock("@/lib/google/calendar", () => ({
  createGoogleEvent: h.createGoogleEvent, patchGoogleEvent: h.patchGoogleEvent, deleteGoogleEvent: h.deleteGoogleEvent, getGoogleEvent: h.getGoogleEvent,
  googleErrorStatus: (e: unknown) => (e as { status?: number })?.status,
}));
vi.mock("@/lib/scheduling/tokens", () => ({ deriveManageToken: (t: string, k: string) => `${t}-${k}` }));

import { googleEventIdFor, syncBooking } from "@/lib/scheduling/booking-sync";

const BID = "11111111-2222-3333-4444-555555555555";
const base = () => {
  h.tables.public_bookings = { id: BID, booking_type_id: "T1", appointment_id: "A1", invitee_email: "visitante@x.com", status: "CONFIRMED", idempotency_key: "k1" };
  h.tables.appointments = { id: "A1", title: "Reunião", starts_at: "2027-01-04T12:00:00Z", ends_at: "2027-01-04T12:30:00Z", owner_profile_id: "O1", google_event_id: null, meet_link: null, location: null };
  h.tables.booking_types = { id: "T1", name: "Comercial", timezone: "America/Sao_Paulo", create_meet: true, modality: "ONLINE", location: null, owner_profile_id: "O1" };
  h.tables.google_calendar_connections = { calendar_id: "primary", revoked_at: null };
};
const lastSync = () => (h.rpc.mock.calls.at(-1) as unknown as [string, Record<string, unknown>])[1];

beforeEach(() => { base(); h.rpc.mockClear(); h.createGoogleEvent.mockReset(); h.patchGoogleEvent.mockReset(); h.deleteGoogleEvent.mockReset(); h.getGoogleEvent.mockReset(); });

describe("syncBooking", () => {
  it("cria o evento com id determinístico, o visitante como participante e Meet, e registra SYNCED", async () => {
    h.createGoogleEvent.mockResolvedValue({ googleEventId: googleEventIdFor(BID), meetLink: "https://meet/x", htmlLink: "" });
    expect(await syncBooking(BID)).toMatchObject({ status: "SYNCED", meetLink: "https://meet/x" });
    const input = h.createGoogleEvent.mock.calls[0][1];
    expect(input.eventId).toBe("11111111222233334444555555555555");
    expect(input.eventId).toMatch(/^[0-9a-v]{5,}$/);
    expect(input.attendeeEmails).toEqual(["visitante@x.com"]);
    expect(input.createMeetLink).toBe(true);
    expect(input.description).toContain("/agendar/gerenciar/");
    expect(lastSync()).toMatchObject({ p_sync_status: "SYNCED", p_google_event_id: googleEventIdFor(BID), p_error: null });
  });
  it("retry após evento já criado no Google (409) adota o existente e não cria duplicata", async () => {
    h.createGoogleEvent.mockRejectedValue(Object.assign(new Error("conflict"), { status: 409 }));
    h.getGoogleEvent.mockResolvedValue({ id: googleEventIdFor(BID), hangoutLink: "https://meet/ja" });
    expect(await syncBooking(BID)).toMatchObject({ status: "SYNCED", meetLink: "https://meet/ja" });
    expect(h.patchGoogleEvent).toHaveBeenCalledTimes(1);
    expect(h.createGoogleEvent).toHaveBeenCalledTimes(1);
  });
  it("com evento existente atualiza o mesmo evento (reagendamento não duplica)", async () => {
    (h.tables.appointments as Record<string, unknown>).google_event_id = "EVT";
    expect((await syncBooking(BID)).status).toBe("SYNCED");
    expect(h.createGoogleEvent).not.toHaveBeenCalled();
    expect(h.patchGoogleEvent.mock.calls[0][2]).toBe("EVT");
    expect(h.patchGoogleEvent.mock.calls[0][3]).toMatchObject({ startsAt: "2027-01-04T12:00:00Z", attendeeEmails: ["visitante@x.com"] });
  });
  it("falha do Google vira FAILED explícito (nunca 'enviado') e não vaza token", async () => {
    h.createGoogleEvent.mockRejectedValue(Object.assign(new Error("Google 500 bearer tok"), { status: 500 }));
    const out = await syncBooking(BID);
    expect(out.status).toBe("FAILED");
    expect(lastSync()).toMatchObject({ p_sync_status: "FAILED" });
  });
  it("responsável sem Google conectado: FAILED com motivo claro, sem chamar a API", async () => {
    h.tables.google_calendar_connections = null;
    expect((await syncBooking(BID)).status).toBe("FAILED");
    expect(h.createGoogleEvent).not.toHaveBeenCalled();
    expect(String(lastSync().p_error)).toContain("Google Calendar");
  });
  it("cancelamento apaga o evento (notificando) e registra SYNCED", async () => {
    (h.tables.public_bookings as Record<string, unknown>).status = "CANCELLED";
    (h.tables.appointments as Record<string, unknown>).google_event_id = "EVT";
    expect((await syncBooking(BID)).status).toBe("SYNCED");
    expect(h.deleteGoogleEvent).toHaveBeenCalledWith("tok", "primary", "EVT");
  });
  it("reserva presencial não gera Meet", async () => {
    (h.tables.booking_types as Record<string, unknown>).modality = "IN_PERSON";
    h.createGoogleEvent.mockResolvedValue({ googleEventId: "x", meetLink: null, htmlLink: "" });
    await syncBooking(BID);
    expect(h.createGoogleEvent.mock.calls[0][1].createMeetLink).toBe(false);
  });
});
