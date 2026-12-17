import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { createInternalAppointment, updateInternalAppointment } from "@/lib/scheduling/mutations";
import type { Appointment } from "@/lib/scheduling/types";

// Gravação = compromisso da Agenda vinculado a uma tarefa de produção (tabela
// production_task_recordings, migration 20270104100000). O compromisso é a fonte de
// verdade; production_tasks.capture_date acompanha a data para o calendário editorial.
interface Result<T> { data: T | null; error: unknown }
interface Db {
  from(table: string): {
    select(cols: string): { eq(c: string, v: string): { maybeSingle(): PromiseLike<Result<Record<string, unknown>>> } };
    insert(row: Record<string, unknown>): PromiseLike<{ error: unknown }>;
    delete(): { eq(c: string, v: string): PromiseLike<{ error: unknown }> };
    update(row: Record<string, unknown>): { eq(c: string, v: string): { eq(c: string, v: string): PromiseLike<{ error: unknown }> } };
  };
}

export interface ScheduleRecordingInput {
  productionTaskId: string;
  date: string; // YYYY-MM-DD, dia operacional da organização
  startTime: string; // HH:MM
  endTime: string;
  location?: string | null;
  ownerProfileId?: string | null;
  attendeeProfileIds?: string[];
  notes?: string | null;
}

export async function scheduleRecording(input: ScheduleRecordingInput): Promise<Appointment> {
  const { organizationId } = await getTenantContext();
  const db = (await createSupabaseClient()) as unknown as Db;

  const { data: task } = await db.from("production_tasks").select("id, title, client_id").eq("id", input.productionTaskId).maybeSingle();
  if (!task) throw new AppError("NOT_FOUND", "Tarefa de produção não encontrada.");

  const startsAt = new Date(`${input.date}T${input.startTime}:00-03:00`).toISOString();
  const endsAt = new Date(`${input.date}T${input.endTime}:00-03:00`).toISOString();
  if (!(endsAt > startsAt)) throw new AppError("VALIDATION_ERROR", "O horário final deve ser depois do inicial.");

  const { data: existing } = await db.from("production_task_recordings").select("appointment_id").eq("production_task_id", input.productionTaskId).maybeSingle();
  const fields = {
    title: `Gravação — ${String(task.title)}`,
    description: input.notes ?? null,
    startsAt,
    endsAt,
    location: input.location ?? null,
    ownerProfileId: input.ownerProfileId ?? null,
    clientId: String(task.client_id),
  };

  let appointment: Appointment;
  if (existing?.appointment_id) {
    appointment = await updateInternalAppointment({ appointmentId: String(existing.appointment_id), ...fields });
  } else {
    appointment = await createInternalAppointment({ ...fields, attendeeProfileIds: input.attendeeProfileIds });
    const { error } = await db.from("production_task_recordings").insert({ appointment_id: appointment.id, production_task_id: input.productionTaskId, organization_id: organizationId });
    if (error) throw new AppError("DATABASE_ERROR", "Compromisso criado, mas falhou o vínculo com a tarefa de produção (a migration 20270104100000 foi aplicada?).", error);
  }
  await setCaptureDate(db, organizationId, input.productionTaskId, input.date);
  return appointment;
}

async function setCaptureDate(db: Db, organizationId: string, taskId: string, date: string | null) {
  const { error } = await db.from("production_tasks").update({ capture_date: date }).eq("id", taskId).eq("organization_id", organizationId);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao atualizar a data de captação da tarefa.", error);
}

// Chamado quando um compromisso é editado/cancelado na Agenda: mantém tarefa e calendário
// editorial no mesmo estado. Compromissos sem vínculo passam sem efeito.
export async function syncRecordingFromAppointment(appointment: Appointment, change: "UPDATED" | "CANCELLED"): Promise<void> {
  const { organizationId, organization } = await getTenantContext();
  const db = (await createSupabaseClient()) as unknown as Db;
  const { data: link, error } = await db.from("production_task_recordings").select("production_task_id").eq("appointment_id", appointment.id).maybeSingle();
  if (error || !link) return;
  const taskId = String(link.production_task_id);
  if (change === "CANCELLED") {
    await db.from("production_task_recordings").delete().eq("appointment_id", appointment.id);
    await setCaptureDate(db, organizationId, taskId, null);
  } else {
    await setCaptureDate(db, organizationId, taskId, dateInTimezone(organization.timezone, new Date(appointment.starts_at)));
  }
}
