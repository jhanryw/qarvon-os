import "server-only";
import { GoogleAuthError } from "@/lib/google/oauth";

const CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

export interface GoogleBusySlot {
  start: string;
  end: string;
}

export interface GoogleEventInput {
  calendarId: string;
  title: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  attendeeEmails?: string[];
  createMeetLink: boolean;
  /** Identificador escolhido por nós (base32hex: 0-9 a-v). Torna a criação idempotente: repetir devolve 409. */
  eventId?: string;
  location?: string;
}

export interface GoogleEventResult {
  googleEventId: string;
  meetLink: string | null;
  htmlLink: string;
}

async function googleFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    let errorReason: string | undefined;
    try {
      errorReason = (JSON.parse(text) as { error?: { status?: string } }).error?.status;
    } catch {
      // Corpo não-JSON.
    }
    throw Object.assign(
      new GoogleAuthError(`Google Calendar API falhou (${response.status}): ${text}`, response.status === 401 || errorReason === "UNAUTHENTICATED"),
      { status: response.status },
    );
  }

  return (await response.json()) as T;
}

// Consulta de disponibilidade — "disponibilidade baseada exclusivamente
// no calendário do responsável comercial" (docs/specs/06-scheduling.md):
// esta é a chamada que lê os horários ocupados do Google em si (eventos
// que o Qarvon OS não criou, ex.: compromissos pessoais do responsável),
// combinada no lado do TypeScript (lib/scheduling/availability.ts) com os
// appointments já registrados no nosso banco.
export async function getGoogleFreeBusy(
  accessToken: string,
  calendarId: string,
  from: string,
  to: string,
): Promise<GoogleBusySlot[]> {
  const result = await googleFetch<{
    calendars: Record<string, { busy: GoogleBusySlot[] }>;
  }>(accessToken, "/freeBusy", {
    method: "POST",
    body: JSON.stringify({ timeMin: from, timeMax: to, items: [{ id: calendarId }] }),
  });
  return result.calendars[calendarId]?.busy ?? [];
}

export async function createGoogleEvent(
  accessToken: string,
  input: GoogleEventInput,
): Promise<GoogleEventResult> {
  const body: Record<string, unknown> = {
    summary: input.title,
    description: input.description,
    start: { dateTime: input.startsAt, timeZone: input.timezone },
    end: { dateTime: input.endsAt, timeZone: input.timezone },
    attendees: input.attendeeEmails?.map((email) => ({ email })),
  };
  if (input.eventId) body.id = input.eventId;
  if (input.location) body.location = input.location;

  if (input.createMeetLink) {
    body.conferenceData = {
      createRequest: {
        requestId: globalThis.crypto.randomUUID(),
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }

  // sendUpdates=all: notificação nativa do Google para os convidados
  // (criação/alteração/cancelamento) — decisão do proprietário de não
  // contratar e-mail transacional (Resend) na V1 (docs/DECISIONS.md),
  // reaproveitando o e-mail que o próprio Google já envia a quem está em
  // "attendees". Sem efeito quando attendeeEmails está vazio (nenhum
  // convidado externo ao dono do evento).
  const params = new URLSearchParams({ sendUpdates: "all" });
  if (input.createMeetLink) params.set("conferenceDataVersion", "1");
  const result = await googleFetch<{
    id: string;
    htmlLink: string;
    hangoutLink?: string;
  }>(accessToken, `/calendars/${encodeURIComponent(input.calendarId)}/events?${params.toString()}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

  return {
    googleEventId: result.id,
    meetLink: result.hangoutLink ?? null,
    htmlLink: result.htmlLink,
  };
}

export async function patchGoogleEvent(
  accessToken: string,
  calendarId: string,
  googleEventId: string,
  patch: { startsAt?: string; endsAt?: string; timezone?: string; description?: string; attendeeEmails?: string[] },
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.attendeeEmails) body.attendees = patch.attendeeEmails.map((email) => ({ email }));
  if (patch.startsAt) body.start = { dateTime: patch.startsAt, timeZone: patch.timezone };
  if (patch.endsAt) body.end = { dateTime: patch.endsAt, timeZone: patch.timezone };

  // sendUpdates=all: mesmo racional de createGoogleEvent — notifica os
  // convidados já salvos no evento sobre a alteração de horário.
  await googleFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}?sendUpdates=all`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export async function deleteGoogleEvent(
  accessToken: string,
  calendarId: string,
  googleEventId: string,
): Promise<void> {
  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}?sendUpdates=all`,
    { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } },
  );
  // 404/410: o evento já não existe no Google (ex.: apagado manualmente) —
  // tratado como sucesso, não como erro (o objetivo — "não existir mais" —
  // já está cumprido).
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    const text = await response.text();
    throw new GoogleAuthError(`Falha ao apagar evento no Google (${response.status}): ${text}`, response.status === 401);
  }
}

/** Status HTTP de um erro da API do Google (undefined se não veio dela). */
export function googleErrorStatus(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error ? Number((error as { status: unknown }).status) : undefined;
}

export async function getGoogleEvent(accessToken: string, calendarId: string, googleEventId: string): Promise<{ id: string; hangoutLink?: string; status?: string }> {
  return googleFetch(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`);
}
