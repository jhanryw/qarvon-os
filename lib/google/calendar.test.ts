// @vitest-environment node
//
// Confirma que criação/atualização/cancelamento de evento sempre pedem
// sendUpdates=all — é como os convidados (lead) são notificados sem
// Resend contratado (docs/DECISIONS.md, decisão do proprietário).
import { afterEach, describe, expect, it, vi } from "vitest";

// lib/google/oauth.ts (de onde calendar.ts importa GoogleAuthError) tem
// `import "server-only"` no topo — o pacote real lança incondicionalmente
// fora do bundler do Next.js, então é mockado aqui (mesmo padrão usado
// para testar outros módulos que dependem de algo que importa server-only
// sem mockar o módulo inteiro).
vi.mock("server-only", () => ({}));

const { createGoogleEvent, patchGoogleEvent, deleteGoogleEvent } = await import("@/lib/google/calendar");

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createGoogleEvent", () => {
  it("inclui sendUpdates=all e os e-mails de attendeeEmails no corpo", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: "evt-1", htmlLink: "https://cal/evt-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await createGoogleEvent("token", {
      calendarId: "cal-1",
      title: "Reunião",
      startsAt: "2026-01-01T10:00:00-03:00",
      endsAt: "2026-01-01T11:00:00-03:00",
      timezone: "America/Sao_Paulo",
      attendeeEmails: ["lead@example.com"],
      createMeetLink: false,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("sendUpdates=all");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.attendees).toEqual([{ email: "lead@example.com" }]);
  });

  it("não inclui attendees quando attendeeEmails está vazio", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: "evt-1", htmlLink: "https://cal/evt-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await createGoogleEvent("token", {
      calendarId: "cal-1",
      title: "Reunião interna",
      startsAt: "2026-01-01T10:00:00-03:00",
      endsAt: "2026-01-01T11:00:00-03:00",
      timezone: "America/Sao_Paulo",
      attendeeEmails: [],
      createMeetLink: false,
    });

    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.attendees).toEqual([]);
  });
});

describe("patchGoogleEvent", () => {
  it("inclui sendUpdates=all na URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    vi.stubGlobal("fetch", fetchMock);

    await patchGoogleEvent("token", "cal-1", "evt-1", { startsAt: "2026-01-01T12:00:00-03:00" });

    expect(String(fetchMock.mock.calls[0][0])).toContain("sendUpdates=all");
  });
});

describe("deleteGoogleEvent", () => {
  it("inclui sendUpdates=all na URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal("fetch", fetchMock);

    await deleteGoogleEvent("token", "cal-1", "evt-1");

    expect(String(fetchMock.mock.calls[0][0])).toContain("sendUpdates=all");
  });
});
