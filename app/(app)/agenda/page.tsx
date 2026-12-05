import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getAgendaRangeData } from "@/lib/scheduling/queries";
import { getAgendaRange, type AgendaView } from "@/lib/scheduling/date-range";
import { utcToZonedParts } from "@/lib/scheduling/timezone";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { listClients } from "@/lib/clients/queries";
import { AppError } from "@/lib/errors";
import { AgendaFilters } from "@/app/(app)/agenda/agenda-filters";
import { NewAppointmentButton } from "@/app/(app)/agenda/appointment-form";

const TIMEZONE = "America/Sao_Paulo";

function parseView(value: string | undefined): AgendaView {
  if (value === "week" || value === "day") return value;
  return "month";
}

function parseDate(value: string | undefined): Date {
  if (value) {
    const parsed = new Date(`${value}T12:00:00-03:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const view = parseView(params.view);
  const referenceDate = parseDate(params.date);
  const range = getAgendaRange(view, referenceDate, TIMEZONE);

  const profileFilter = params.profileId || null;
  const clientFilter = params.clientId || null;
  const typeFilter = params.type || null; // MEETING | CAPTURE | DEADLINE

  let errorMessage: string | null = null;
  let agenda: Awaited<ReturnType<typeof getAgendaRangeData>> | null = null;
  const [profiles, clientsResult] = await Promise.all([
    listOrganizationProfiles({ includeInactive: true }),
    listClients({ pageSize: 200 }),
  ]);

  try {
    agenda = await getAgendaRangeData(range.from, range.to);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar a agenda agora.";
  }

  const profileNameById = new Map(profiles.map((p) => [p.id, p.name]));
  const clientNameById = new Map(clientsResult.clients.map((c) => [c.id, c.trade_name]));

  interface DayItem {
    kind: "MEETING" | "CAPTURE" | "DEADLINE";
    id: string;
    date: string;
    title: string;
    timeLabel: string | null;
    ownerName: string | null;
    clientName: string | null;
    cancelled: boolean;
  }

  const byDay = new Map<string, DayItem[]>();

  function pushItem(dateKey: string, item: DayItem) {
    const list = byDay.get(dateKey) ?? [];
    list.push(item);
    byDay.set(dateKey, list);
  }

  if (agenda) {
    for (const appointment of agenda.appointments) {
      if (profileFilter) {
        const attendees = agenda.attendeesByAppointment.get(appointment.id) ?? [];
        const matchesOwner = appointment.owner_profile_id === profileFilter;
        const matchesAttendee = attendees.includes(profileFilter);
        if (!matchesOwner && !matchesAttendee) continue;
      }
      if (clientFilter && appointment.client_id !== clientFilter) continue;
      if (typeFilter && typeFilter !== "MEETING") continue;

      const local = utcToZonedParts(new Date(appointment.starts_at), TIMEZONE);
      const dateKey = `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
      pushItem(dateKey, {
        kind: "MEETING",
        id: appointment.id,
        date: dateKey,
        title: appointment.title,
        timeLabel: `${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}`,
        ownerName: appointment.owner_profile_id ? profileNameById.get(appointment.owner_profile_id) ?? null : null,
        clientName: appointment.client_id ? clientNameById.get(appointment.client_id) ?? null : null,
        cancelled: appointment.status === "CANCELLED",
      });
    }

    for (const item of agenda.productionOverlay) {
      if (profileFilter && item.responsible_profile_id !== profileFilter) continue;
      if (clientFilter && item.client_id !== clientFilter) continue;
      if (typeFilter && typeFilter !== item.kind) continue;

      pushItem(item.date, {
        kind: item.kind,
        id: `${item.kind}-${item.id}`,
        date: item.date,
        title: item.title,
        timeLabel: null,
        ownerName: item.responsible_profile_id ? profileNameById.get(item.responsible_profile_id) ?? null : null,
        clientName: clientNameById.get(item.client_id) ?? null,
        cancelled: false,
      });
    }
  }

  const sortedDays = Array.from(byDay.keys()).sort();

  const prevParams = new URLSearchParams(params as Record<string, string>);
  const nextParams = new URLSearchParams(params as Record<string, string>);
  const stepDays = view === "day" ? 1 : view === "week" ? 7 : 30;
  prevParams.set("date", shiftDate(referenceDate, -stepDays));
  nextParams.set("date", shiftDate(referenceDate, stepDays));

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Agenda</h1>
          <p className="text-sm text-neutral-500">{range.label}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/agenda?${prevParams.toString()}`}>
            <Button type="button" variant="secondary">
              ← Anterior
            </Button>
          </Link>
          <Link href={`/agenda?${nextParams.toString()}`}>
            <Button type="button" variant="secondary">
              Próximo →
            </Button>
          </Link>
          <NewAppointmentButton profiles={profiles} clients={clientsResult.clients} />
        </div>
      </div>

      <AgendaFilters profiles={profiles} clients={clientsResult.clients} currentParams={params} />

      {errorMessage && (
        <Card className="mt-4">
          <p className="text-sm text-red-600">{errorMessage}</p>
        </Card>
      )}

      <div className="mt-4 space-y-4">
        {sortedDays.length === 0 && !errorMessage && (
          <Card>
            <p className="text-sm text-neutral-400">Nenhum compromisso neste período.</p>
          </Card>
        )}
        {sortedDays.map((day) => (
          <Card key={day}>
            <h2 className="mb-3 text-sm font-semibold text-neutral-900">{formatDayLabel(day)}</h2>
            <ul className="space-y-2">
              {(byDay.get(day) ?? [])
                .sort((a, b) => (a.timeLabel ?? "").localeCompare(b.timeLabel ?? ""))
                .map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-center gap-3 rounded-md border px-3 py-2 text-sm ${
                      item.cancelled
                        ? "border-neutral-200 bg-neutral-50 text-neutral-400 line-through"
                        : item.kind === "MEETING"
                          ? "border-blue-200 bg-blue-50"
                          : item.kind === "CAPTURE"
                            ? "border-purple-200 bg-purple-50"
                            : "border-amber-200 bg-amber-50"
                    }`}
                  >
                    <span className="w-12 shrink-0 font-medium text-neutral-700">{item.timeLabel ?? "—"}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                        item.kind === "MEETING" ? "bg-blue-200 text-blue-800" : item.kind === "CAPTURE" ? "bg-purple-200 text-purple-800" : "bg-amber-200 text-amber-800"
                      }`}
                    >
                      {item.kind === "MEETING" ? "Reunião" : item.kind === "CAPTURE" ? "Gravação" : "Entrega"}
                    </span>
                    <span className="flex-1 truncate text-neutral-800">{item.title}</span>
                    {item.clientName && <span className="shrink-0 text-xs text-neutral-500">{item.clientName}</span>}
                    {item.ownerName && <span className="shrink-0 text-xs text-neutral-400">{item.ownerName}</span>}
                  </li>
                ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

function shiftDate(date: Date, days: number): string {
  const shifted = new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
  const local = utcToZonedParts(shifted, TIMEZONE);
  return `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
}

function formatDayLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][
    new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  ];
  return `${weekday}, ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}
