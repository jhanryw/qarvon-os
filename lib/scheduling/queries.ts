import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";
import type { Appointment, AppointmentAttendee, GoogleCalendarConnection, CommercialAvailabilityRules } from "@/lib/scheduling/types";

interface Filterable<T> {
  eq(column: string, value: string): Filterable<T>;
  in(column: string, values: string[]): Promise<{ data: T[] | null; error: { message: string } | null }>;
  gte(column: string, value: string): Filterable<T>;
  lte(column: string, value: string): Filterable<T>;
  order(column: string, opts: { ascending: boolean }): Promise<{ data: T[] | null; error: { message: string } | null }>;
  maybeSingle(): Promise<{ data: T | null; error: { message: string } | null }>;
}

interface SchedulingClient {
  from(table: "appointments"): { select(columns: string): Filterable<Appointment> };
  from(table: "appointment_attendees"): { select(columns: string): Filterable<AppointmentAttendee> };
  from(table: "google_calendar_connections"): { select(columns: string): Filterable<GoogleCalendarConnection> };
  from(table: "commercial_availability_rules"): { select(columns: string): Filterable<CommercialAvailabilityRules> };
}

export interface ProductionOverlayItem {
  id: string;
  title: string;
  client_id: string;
  responsible_profile_id: string | null;
  kind: "CAPTURE" | "DEADLINE";
  date: string; // date, não timestamptz — production_tasks não tem horário
}

interface ProductionTasksClient {
  from(table: "production_tasks"): {
    select(columns: string): Filterable<{
      id: string;
      title: string;
      client_id: string;
      responsible_profile_id: string | null;
      capture_date: string | null;
      production_deadline: string | null;
    }>;
  };
}

export interface AgendaRangeData {
  appointments: Appointment[];
  attendeesByAppointment: Map<string, string[]>;
  productionOverlay: ProductionOverlayItem[];
}

// Agenda consolidada por período — appointments (compromissos reais) +
// sobreposição de leitura de production_tasks (gravações/entregas), nunca
// cópia de dados: a origem das datas de produção continua sendo
// production_tasks (docs/specs/06-scheduling.md: "não duplique os
// registros de produção").
export async function getAgendaRangeData(from: string, to: string): Promise<AgendaRangeData> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as SchedulingClient & ProductionTasksClient;

  const { data: appointments, error: appointmentsError } = await supabase
    .from("appointments")
    .select("*")
    .eq("organization_id", organizationId)
    .gte("starts_at", from)
    .lte("starts_at", to)
    .order("starts_at", { ascending: true });

  if (appointmentsError) {
    logSupabaseError("scheduling.getAgendaRangeData:appointments", appointmentsError);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar a agenda.", appointmentsError);
  }

  const appointmentIds = (appointments ?? []).map((a) => a.id);
  const attendeesByAppointment = new Map<string, string[]>();
  if (appointmentIds.length > 0) {
    const { data: attendees, error: attendeesError } = await supabase
      .from("appointment_attendees")
      .select("appointment_id, profile_id")
      .in("appointment_id", appointmentIds);
    if (attendeesError) {
      logSupabaseError("scheduling.getAgendaRangeData:attendees", attendeesError);
      throw new AppError("DATABASE_ERROR", "Falha ao consultar participantes da agenda.", attendeesError);
    }
    for (const row of attendees ?? []) {
      const list = attendeesByAppointment.get(row.appointment_id) ?? [];
      list.push(row.profile_id);
      attendeesByAppointment.set(row.appointment_id, list);
    }
  }

  const { data: tasks, error: tasksError } = await supabase
    .from("production_tasks")
    .select("id, title, client_id, responsible_profile_id, capture_date, production_deadline")
    .eq("organization_id", organizationId)
    .order("id", { ascending: true });

  if (tasksError) {
    logSupabaseError("scheduling.getAgendaRangeData:production_tasks", tasksError);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefas de produção.", tasksError);
  }

  const productionOverlay: ProductionOverlayItem[] = [];
  for (const task of tasks ?? []) {
    if (task.capture_date && task.capture_date >= from.slice(0, 10) && task.capture_date <= to.slice(0, 10)) {
      productionOverlay.push({
        id: task.id,
        title: task.title,
        client_id: task.client_id,
        responsible_profile_id: task.responsible_profile_id,
        kind: "CAPTURE",
        date: task.capture_date,
      });
    }
    if (
      task.production_deadline &&
      task.production_deadline >= from.slice(0, 10) &&
      task.production_deadline <= to.slice(0, 10)
    ) {
      productionOverlay.push({
        id: task.id,
        title: task.title,
        client_id: task.client_id,
        responsible_profile_id: task.responsible_profile_id,
        kind: "DEADLINE",
        date: task.production_deadline,
      });
    }
  }

  return { appointments: appointments ?? [], attendeesByAppointment, productionOverlay };
}

export async function listGoogleCalendarConnections(): Promise<GoogleCalendarConnection[]> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as SchedulingClient;
  const { data, error } = await supabase
    .from("google_calendar_connections")
    .select("*")
    .eq("organization_id", organizationId)
    .order("connected_at", { ascending: false });
  if (error) {
    logSupabaseError("scheduling.listGoogleCalendarConnections", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar conexões do Google Calendar.", error);
  }
  return data ?? [];
}

export async function getCommercialAvailabilityRules(): Promise<CommercialAvailabilityRules | null> {
  const { organizationId } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as SchedulingClient;
  const { data, error } = await supabase
    .from("commercial_availability_rules")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) {
    logSupabaseError("scheduling.getCommercialAvailabilityRules", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar a disponibilidade comercial.", error);
  }
  return data ?? null;
}
