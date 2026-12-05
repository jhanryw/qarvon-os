import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { mapQarvonError, AppError } from "@/lib/errors";
import type { Appointment, CommercialAvailabilityRules } from "@/lib/scheduling/types";

interface SchedulingRpcClient {
  rpc(
    fn: "create_internal_appointment",
    args: {
      p_title: string;
      p_description: string | null;
      p_starts_at: string;
      p_ends_at: string;
      p_location: string | null;
      p_owner_profile_id: string | null;
      p_client_id: string | null;
      p_attendee_profile_ids: string[] | null;
    },
  ): Promise<{ data: Appointment | null; error: { message: string } | null }>;
  rpc(
    fn: "update_internal_appointment",
    args: {
      p_appointment_id: string;
      p_title: string;
      p_description: string | null;
      p_starts_at: string;
      p_ends_at: string;
      p_location: string | null;
      p_owner_profile_id: string | null;
      p_client_id: string | null;
    },
  ): Promise<{ data: Appointment | null; error: { message: string } | null }>;
  rpc(
    fn: "cancel_appointment",
    args: { p_appointment_id: string; p_reason: string | null },
  ): Promise<{ data: Appointment | null; error: { message: string } | null }>;
  rpc(
    fn: "upsert_commercial_availability_rules",
    args: {
      p_responsible_profile_id: string;
      p_timezone: string;
      p_weekly_hours: Record<string, [string, string][]>;
      p_meeting_duration_minutes: number;
      p_buffer_minutes: number;
      p_min_notice_hours: number;
      p_max_days_ahead: number;
      p_event_title_template: string;
    },
  ): Promise<{ data: CommercialAvailabilityRules | null; error: { message: string } | null }>;
}

export interface CreateAppointmentInput {
  title: string;
  description?: string | null;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  ownerProfileId?: string | null;
  clientId?: string | null;
  attendeeProfileIds?: string[];
}

export async function createInternalAppointment(input: CreateAppointmentInput): Promise<Appointment> {
  const supabase = (await createSupabaseClient()) as unknown as SchedulingRpcClient;
  const { data, error } = await supabase.rpc("create_internal_appointment", {
    p_title: input.title,
    p_description: input.description ?? null,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_location: input.location ?? null,
    p_owner_profile_id: input.ownerProfileId ?? null,
    p_client_id: input.clientId ?? null,
    p_attendee_profile_ids: input.attendeeProfileIds ?? null,
  });
  if (error) throw mapQarvonError(error, "Falha ao criar o compromisso.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao criar o compromisso.");
  return data;
}

export interface UpdateAppointmentInput {
  appointmentId: string;
  title: string;
  description?: string | null;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  ownerProfileId?: string | null;
  clientId?: string | null;
}

export async function updateInternalAppointment(input: UpdateAppointmentInput): Promise<Appointment> {
  const supabase = (await createSupabaseClient()) as unknown as SchedulingRpcClient;
  const { data, error } = await supabase.rpc("update_internal_appointment", {
    p_appointment_id: input.appointmentId,
    p_title: input.title,
    p_description: input.description ?? null,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_location: input.location ?? null,
    p_owner_profile_id: input.ownerProfileId ?? null,
    p_client_id: input.clientId ?? null,
  });
  if (error) throw mapQarvonError(error, "Falha ao atualizar o compromisso.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao atualizar o compromisso.");
  return data;
}

export async function cancelAppointment(appointmentId: string, reason?: string | null): Promise<Appointment> {
  const supabase = (await createSupabaseClient()) as unknown as SchedulingRpcClient;
  const { data, error } = await supabase.rpc("cancel_appointment", {
    p_appointment_id: appointmentId,
    p_reason: reason ?? null,
  });
  if (error) throw mapQarvonError(error, "Falha ao cancelar o compromisso.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao cancelar o compromisso.");
  return data;
}

export interface UpsertAvailabilityRulesInput {
  responsibleProfileId: string;
  timezone: string;
  weeklyHours: Record<string, [string, string][]>;
  meetingDurationMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  eventTitleTemplate: string;
}

export async function upsertCommercialAvailabilityRules(
  input: UpsertAvailabilityRulesInput,
): Promise<CommercialAvailabilityRules> {
  const supabase = (await createSupabaseClient()) as unknown as SchedulingRpcClient;
  const { data, error } = await supabase.rpc("upsert_commercial_availability_rules", {
    p_responsible_profile_id: input.responsibleProfileId,
    p_timezone: input.timezone,
    p_weekly_hours: input.weeklyHours,
    p_meeting_duration_minutes: input.meetingDurationMinutes,
    p_buffer_minutes: input.bufferMinutes,
    p_min_notice_hours: input.minNoticeHours,
    p_max_days_ahead: input.maxDaysAhead,
    p_event_title_template: input.eventTitleTemplate,
  });
  if (error) throw mapQarvonError(error, "Falha ao salvar a disponibilidade comercial.");
  if (!data) throw new AppError("DATABASE_ERROR", "Falha ao salvar a disponibilidade comercial.");
  return data;
}
