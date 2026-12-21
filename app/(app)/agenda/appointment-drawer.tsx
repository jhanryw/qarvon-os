"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { DeleteRecordButton } from "@/components/ui/delete-record-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { updateAppointmentAction, cancelAppointmentAction } from "@/lib/scheduling/actions";
import type { Appointment } from "@/lib/scheduling/types";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { Client } from "@/lib/clients/queries";

interface AppointmentDrawerProps {
  appointment: Appointment | null;
  attendeeIds: string[];
  profiles: ProfileOption[];
  clients: Client[];
  onClose: () => void;
}

function toLocalDateTimeParts(iso: string): { date: string; time: string } {
  const local = new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const [date, time] = local.split(" ");
  return { date, time: time.slice(0, 5) };
}

export function AppointmentDrawer({ appointment, attendeeIds, profiles, clients, onClose }: AppointmentDrawerProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const profileNameById = new Map(profiles.map((p) => [p.id, p.name]));
  const clientNameById = new Map(clients.map((c) => [c.id, c.trade_name]));

  function close() {
    setIsEditing(false);
    setIsCancelling(false);
    setError(null);
    onClose();
  }

  function handleEditSubmit(formData: FormData) {
    if (!appointment) return;
    setError(null);
    const date = formData.get("date") as string;
    const startTime = formData.get("startTime") as string;
    const endTime = formData.get("endTime") as string;
    const startsAt = new Date(`${date}T${startTime}:00-03:00`).toISOString();
    const endsAt = new Date(`${date}T${endTime}:00-03:00`).toISOString();

    startTransition(async () => {
      const result = await updateAppointmentAction({
        appointmentId: appointment.id,
        title: formData.get("title"),
        description: formData.get("description") || null,
        startsAt,
        endsAt,
        location: formData.get("location") || null,
        ownerProfileId: formData.get("ownerProfileId") || null,
        clientId: formData.get("clientId") || null,
      });
      if (result.status === "error") {
        setError(result.message ?? "Erro ao salvar o compromisso.");
        return;
      }
      setIsEditing(false);
      router.refresh();
      close();
    });
  }

  function handleCancel(reason: string) {
    if (!appointment) return;
    setError(null);
    startTransition(async () => {
      const result = await cancelAppointmentAction({ appointmentId: appointment.id, reason: reason || null });
      if (result.status === "error") {
        setError(result.message ?? "Erro ao cancelar o compromisso.");
        return;
      }
      router.refresh();
      close();
    });
  }

  if (!appointment) {
    return (
      <Sheet open={false} onClose={close} title="Compromisso">
        {null}
      </Sheet>
    );
  }

  const { date, time: startTime } = toLocalDateTimeParts(appointment.starts_at);
  const { time: endTime } = toLocalDateTimeParts(appointment.ends_at);
  const isCancelled = appointment.status === "CANCELLED";

  return (
    <Sheet open={appointment !== null} onClose={close} title={appointment.title}>
      {isEditing ? (
        <form action={handleEditSubmit} className="space-y-4">
          <div>
            <Label htmlFor="title">Título</Label>
            <Input id="title" name="title" defaultValue={appointment.title} required autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="date">Data</Label>
              <Input id="date" name="date" type="date" defaultValue={date} required />
            </div>
            <div>
              <Label htmlFor="startTime">Início</Label>
              <Input id="startTime" name="startTime" type="time" defaultValue={startTime} required />
            </div>
            <div>
              <Label htmlFor="endTime">Fim</Label>
              <Input id="endTime" name="endTime" type="time" defaultValue={endTime} required />
            </div>
          </div>
          <div>
            <Label htmlFor="ownerProfileId">Responsável (calendário)</Label>
            <Select id="ownerProfileId" name="ownerProfileId" defaultValue={appointment.owner_profile_id ?? ""}>
              <option value="">Nenhum</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="clientId">Cliente</Label>
            <Select id="clientId" name="clientId" defaultValue={appointment.client_id ?? ""}>
              <option value="">Nenhum</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.trade_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="location">Local / link</Label>
            <Input id="location" name="location" defaultValue={appointment.location ?? ""} />
          </div>
          <div>
            <Label htmlFor="description">Descrição</Label>
            <Textarea id="description" name="description" rows={3} defaultValue={appointment.description ?? ""} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando..." : "Salvar"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setIsEditing(false)} disabled={pending}>
              Cancelar edição
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {isCancelled && (
            <p className="rounded-md bg-foreground-muted/10 px-3 py-2 text-xs text-foreground-muted">
              Compromisso cancelado em{" "}
              {appointment.cancelled_at ? new Date(appointment.cancelled_at).toLocaleString("pt-BR") : "—"}
              {appointment.cancellation_reason ? ` — motivo: ${appointment.cancellation_reason}` : ""}.
            </p>
          )}

          {appointment.description && <p className="text-sm text-foreground-secondary">{appointment.description}</p>}

          <div className="grid grid-cols-2 gap-2 text-xs text-foreground-muted">
            <p>Data: {new Date(appointment.starts_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
            <p>
              Horário: {startTime} – {endTime}
            </p>
            <p>Status: {isCancelled ? "Cancelado" : "Confirmado"}</p>
            <p>Origem: {appointment.source === "PUBLIC_BOOKING" ? "Agendamento público" : "Interno"}</p>
            {appointment.client_id && <p>Cliente: {clientNameById.get(appointment.client_id) ?? "—"}</p>}
            {appointment.owner_profile_id && (
              <p>Responsável: {profileNameById.get(appointment.owner_profile_id) ?? "—"}</p>
            )}
          </div>

          {attendeeIds.length > 0 && (
            <div>
              <p className="text-xs font-medium text-foreground-muted">Participantes</p>
              <ul className="text-sm text-foreground-secondary">
                {attendeeIds.map((id) => (
                  <li key={id}>{profileNameById.get(id) ?? id}</li>
                ))}
              </ul>
            </div>
          )}

          {(appointment.location || appointment.meet_link) && (
            <div>
              <p className="text-xs font-medium text-foreground-muted">Local / link</p>
              {appointment.location && <p className="text-sm text-foreground-secondary">{appointment.location}</p>}
              {appointment.meet_link && (
                <a href={appointment.meet_link} target="_blank" rel="noreferrer" className="text-sm text-accent">
                  {appointment.meet_link}
                </a>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          {!isCancelled && !isCancelling && (
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setIsEditing(true)}>
                Editar
              </Button>
              <Button type="button" variant="secondary" onClick={() => setIsCancelling(true)}>
                Cancelar compromisso
              </Button>
              <DeleteRecordButton entity="appointment" id={appointment.id} label="Excluir" onDeleted={onClose} />
            </div>
          )}

          {isCancelling && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <p className="text-sm text-foreground-secondary">
                Confirma o cancelamento deste compromisso? Esta ação não exclui o registro, apenas marca como
                cancelado.
              </p>
              <Textarea
                id="cancelReason"
                rows={2}
                placeholder="Motivo (opcional)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="text-danger"
                  disabled={pending}
                  onClick={() => handleCancel(cancelReason)}
                >
                  {pending ? "Cancelando..." : "Confirmar cancelamento"}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setIsCancelling(false)} disabled={pending}>
                  Voltar
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
