"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { AppointmentDrawer } from "@/app/(app)/agenda/appointment-drawer";
import type { Appointment } from "@/lib/scheduling/types";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { Client } from "@/lib/clients/queries";

export interface DayItem {
  kind: "MEETING" | "CAPTURE" | "DEADLINE";
  id: string;
  appointmentId: string | null;
  title: string;
  timeLabel: string | null;
  ownerName: string | null;
  clientName: string | null;
  cancelled: boolean;
}

interface AgendaDayListProps {
  sortedDays: string[];
  byDay: Record<string, DayItem[]>;
  appointmentsById: Record<string, Appointment>;
  attendeesByAppointment: Record<string, string[]>;
  profiles: ProfileOption[];
  clients: Client[];
}

function formatDayLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][
    new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  ];
  return `${weekday}, ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function AgendaDayList({
  sortedDays,
  byDay,
  appointmentsById,
  attendeesByAppointment,
  profiles,
  clients,
}: AgendaDayListProps) {
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const selectedAppointment = selectedAppointmentId ? (appointmentsById[selectedAppointmentId] ?? null) : null;

  return (
    <>
      <div className="mt-4 space-y-4">
        {sortedDays.length === 0 && (
          <Card>
            <p className="text-sm text-neutral-400">Nenhum compromisso neste período.</p>
          </Card>
        )}
        {sortedDays.map((day) => (
          <Card key={day}>
            <h2 className="mb-3 text-sm font-semibold text-neutral-900">{formatDayLabel(day)}</h2>
            <ul className="space-y-2">
              {(byDay[day] ?? [])
                .slice()
                .sort((a, b) => (a.timeLabel ?? "").localeCompare(b.timeLabel ?? ""))
                .map((item) => {
                  const clickable = item.kind === "MEETING" && item.appointmentId !== null;
                  return (
                    <li
                      key={item.id}
                      role={clickable ? "button" : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? () => setSelectedAppointmentId(item.appointmentId) : undefined}
                      onKeyDown={
                        clickable
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") setSelectedAppointmentId(item.appointmentId);
                            }
                          : undefined
                      }
                      className={`flex items-center gap-3 rounded-md border px-3 py-2 text-sm ${
                        clickable ? "cursor-pointer hover:brightness-95" : ""
                      } ${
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
                          item.kind === "MEETING"
                            ? "bg-blue-200 text-blue-800"
                            : item.kind === "CAPTURE"
                              ? "bg-purple-200 text-purple-800"
                              : "bg-amber-200 text-amber-800"
                        }`}
                      >
                        {item.kind === "MEETING" ? "Reunião" : item.kind === "CAPTURE" ? "Gravação" : "Entrega"}
                      </span>
                      <span className="flex-1 truncate text-neutral-800">{item.title}</span>
                      {item.clientName && <span className="shrink-0 text-xs text-neutral-500">{item.clientName}</span>}
                      {item.ownerName && <span className="shrink-0 text-xs text-neutral-400">{item.ownerName}</span>}
                    </li>
                  );
                })}
            </ul>
          </Card>
        ))}
      </div>

      <AppointmentDrawer
        appointment={selectedAppointment}
        attendeeIds={selectedAppointmentId ? (attendeesByAppointment[selectedAppointmentId] ?? []) : []}
        profiles={profiles}
        clients={clients}
        onClose={() => setSelectedAppointmentId(null)}
      />
    </>
  );
}
