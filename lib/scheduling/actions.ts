"use server";

import { z } from "zod";
import {
  createAppointmentSchema,
  updateAppointmentSchema,
  cancelAppointmentSchema,
  availabilityRulesSchema,
} from "@/lib/scheduling/schemas";
import {
  createInternalAppointment,
  updateInternalAppointment,
  cancelAppointment as cancelAppointmentMutation,
  upsertCommercialAvailabilityRules,
} from "@/lib/scheduling/mutations";
import { getAgendaRangeData, listGoogleCalendarConnections, getCommercialAvailabilityRules } from "@/lib/scheduling/queries";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { syncAppointmentToGoogle, updateAppointmentOnGoogle, cancelAppointmentOnGoogle } from "@/lib/scheduling/google-sync";
import { syncBookingForAppointment } from "@/lib/scheduling/booking-sync";
import { scheduleRecording, syncRecordingFromAppointment } from "@/lib/scheduling/recordings";
import { AppError } from "@/lib/errors";
import type { Appointment, GoogleCalendarConnection, CommercialAvailabilityRules } from "@/lib/scheduling/types";
import type { AgendaRangeData } from "@/lib/scheduling/queries";

export interface SchedulingActionResult {
  status: "success" | "error";
  message?: string;
  /** Aviso não-bloqueante (ex.: compromisso salvo mas não enviado ao Google). */
  notice?: string;
}

function friendlyMessage(error: AppError): string {
  if (error.code === "APPOINTMENT_CONFLICT") {
    return "Já existe um compromisso nesse horário para este responsável.";
  }
  if (error.code === "VALIDATION_ERROR" || error.code === "NOT_FOUND" || error.code === "INVALID_OWNER") {
    return error.message;
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export interface AgendaRangeResult extends SchedulingActionResult {
  agenda?: AgendaRangeData;
}

export async function getAgendaRangeAction(from: string, to: string): Promise<AgendaRangeResult> {
  try {
    const agenda = await getAgendaRangeData(from, to);
    return { status: "success", agenda };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("getAgendaRangeAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar a agenda." };
  }
}

export interface AppointmentActionResult extends SchedulingActionResult {
  appointment?: Appointment;
}

export async function createAppointmentAction(input: unknown): Promise<AppointmentActionResult> {
  try {
    const parsed = createAppointmentSchema.parse(input);
    const appointment = await createInternalAppointment(parsed);
    const sync = await syncAppointmentToGoogle(appointment);
    return { status: "success", appointment, notice: sync.notice };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("createAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível criar o compromisso." };
  }
}

export async function updateAppointmentAction(input: unknown): Promise<AppointmentActionResult> {
  try {
    const parsed = updateAppointmentSchema.parse(input);
    const appointment = await updateInternalAppointment(parsed);
    await syncRecordingFromAppointment(appointment, "UPDATED");
    const sync = (await syncBookingForAppointment(appointment.id)) ?? (await updateAppointmentOnGoogle(appointment));
    return { status: "success", appointment, notice: "notice" in sync ? sync.notice : undefined };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("updateAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível atualizar o compromisso." };
  }
}

export async function cancelAppointmentAction(input: unknown): Promise<AppointmentActionResult> {
  try {
    const parsed = cancelAppointmentSchema.parse(input);
    const appointment = await cancelAppointmentMutation(parsed.appointmentId, parsed.reason);
    await syncRecordingFromAppointment(appointment, "CANCELLED");
    const sync = (await syncBookingForAppointment(appointment.id)) ?? (await cancelAppointmentOnGoogle(appointment));
    return { status: "success", appointment, notice: "notice" in sync ? sync.notice : undefined };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("cancelAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível cancelar o compromisso." };
  }
}

export interface GoogleConnectionsResult extends SchedulingActionResult {
  connections?: GoogleCalendarConnection[];
}

export async function listGoogleCalendarConnectionsAction(): Promise<GoogleConnectionsResult> {
  try {
    const connections = await listGoogleCalendarConnections();
    return { status: "success", connections };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("listGoogleCalendarConnectionsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar as conexões do Google." };
  }
}

export interface AvailabilityRulesResult extends SchedulingActionResult {
  rules?: CommercialAvailabilityRules | null;
}

export async function getCommercialAvailabilityRulesAction(): Promise<AvailabilityRulesResult> {
  try {
    const rules = await getCommercialAvailabilityRules();
    return { status: "success", rules };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("getCommercialAvailabilityRulesAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar a disponibilidade comercial." };
  }
}

export async function upsertCommercialAvailabilityRulesAction(input: unknown): Promise<AvailabilityRulesResult> {
  try {
    const parsed = availabilityRulesSchema.parse(input);
    const rules = await upsertCommercialAvailabilityRules(parsed);
    return { status: "success", rules };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    }
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("upsertCommercialAvailabilityRulesAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível salvar a disponibilidade comercial." };
  }
}

interface DisconnectGoogleRpcClient {
  rpc(fn: "disconnect_google_calendar"): Promise<{ error: unknown }>;
}

export async function disconnectGoogleCalendarAction(): Promise<SchedulingActionResult> {
  try {
    const supabase = (await createSupabaseClient()) as unknown as DisconnectGoogleRpcClient;
    const { error } = await supabase.rpc("disconnect_google_calendar");
    if (error) throw new AppError("DATABASE_ERROR", "Falha ao desconectar o Google Calendar.", error);
    return { status: "success" };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    console.error("disconnectGoogleCalendarAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível desconectar o Google Calendar." };
  }
}

const scheduleRecordingSchema = z.object({
  productionTaskId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  location: z.string().trim().max(300).optional().nullable(),
  ownerProfileId: z.string().uuid().optional().nullable(),
  attendeeProfileIds: z.array(z.string().uuid()).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

// Agenda uma gravação (ou reagenda a existente): cria/atualiza o compromisso da Agenda,
// vincula à tarefa e acompanha a data de captação (calendário editorial).
export async function scheduleRecordingAction(input: unknown): Promise<AppointmentActionResult> {
  try {
    const parsed = scheduleRecordingSchema.parse(input);
    const appointment = await scheduleRecording(parsed);
    const sync = appointment.google_event_id ? await updateAppointmentOnGoogle(appointment) : await syncAppointmentToGoogle(appointment);
    return { status: "success", appointment, notice: sync.notice };
  } catch (error) {
    if (error instanceof z.ZodError) return { status: "error", message: error.issues[0]?.message ?? "Dados inválidos." };
    if (error instanceof AppError) return { status: "error", message: friendlyMessage(error) };
    throw error;
  }
}
