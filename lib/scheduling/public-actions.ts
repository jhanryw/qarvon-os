"use server";

import { headers } from "next/headers";
import {
  issuePublicBookingLink,
  getPublicBookingContext,
  getPublicAvailableSlots,
  bookPublicAppointment,
  cancelPublicAppointmentByToken,
  reschedulePublicAppointmentByToken,
  getRescheduleAvailableSlots,
} from "@/lib/scheduling/public-booking";
import { AppError } from "@/lib/errors";
import type { SchedulingActionResult } from "@/lib/scheduling/actions";
import type { PublicBookingContext } from "@/lib/scheduling/public-booking";
import type { Appointment } from "@/lib/scheduling/types";

function friendlyPublicMessage(error: AppError): string {
  if (error.code === "BOOKING_LINK_INVALID") {
    return "Este link de agendamento não é mais válido. Peça um novo link à Qarvon.";
  }
  if (error.code === "BOOKING_SLOT_UNAVAILABLE") {
    return "Esse horário acabou de ficar indisponível. Escolha outro horário.";
  }
  if (error.code === "NOT_FOUND") {
    return "Agendamento não encontrado.";
  }
  return "Não foi possível concluir. Tente novamente em instantes.";
}

async function resolveBaseUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("host");
  const protocol = host?.startsWith("localhost") ? "http" : "https";
  return `${protocol}://${host}`;
}

export interface IssueBookingLinkResult extends SchedulingActionResult {
  url?: string;
}

// Chamado pela página do lead no CRM (autenticado) depois que ele é
// qualificado — ver botão "Enviar link de agendamento" em
// app/(app)/crm/scheduling-link-button.tsx.
export async function issuePublicBookingLinkAction(leadId: string): Promise<IssueBookingLinkResult> {
  try {
    const baseUrl = await resolveBaseUrl();
    const url = await issuePublicBookingLink(leadId, baseUrl);
    return { status: "success", url };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("issuePublicBookingLinkAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível gerar o link de agendamento." };
  }
}

export interface PublicBookingContextResult extends SchedulingActionResult {
  context?: PublicBookingContext;
  slots?: { startsAt: string; endsAt: string }[];
}

export async function getPublicBookingPageDataAction(token: string): Promise<PublicBookingContextResult> {
  try {
    const context = await getPublicBookingContext(token);
    const slots = context.status === "PENDING" ? await getPublicAvailableSlots(token) : [];
    return { status: "success", context, slots };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("getPublicBookingPageDataAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar a página de agendamento." };
  }
}

export interface BookAppointmentResult extends SchedulingActionResult {
  appointment?: Appointment;
}

export async function bookPublicAppointmentAction(
  token: string,
  startsAt: string,
  endsAt: string,
): Promise<BookAppointmentResult> {
  try {
    const appointment = await bookPublicAppointment(token, startsAt, endsAt);
    return { status: "success", appointment };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("bookPublicAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível confirmar o agendamento." };
  }
}

export async function cancelPublicAppointmentAction(token: string): Promise<BookAppointmentResult> {
  try {
    const appointment = await cancelPublicAppointmentByToken(token);
    return { status: "success", appointment };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("cancelPublicAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível cancelar o agendamento." };
  }
}

export async function reschedulePublicAppointmentAction(
  token: string,
  startsAt: string,
  endsAt: string,
): Promise<BookAppointmentResult> {
  try {
    const appointment = await reschedulePublicAppointmentByToken(token, startsAt, endsAt);
    return { status: "success", appointment };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("reschedulePublicAppointmentAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível reagendar." };
  }
}

export interface RescheduleSlotsResult extends SchedulingActionResult {
  slots?: { startsAt: string; endsAt: string }[];
}

export async function getRescheduleSlotsAction(token: string): Promise<RescheduleSlotsResult> {
  try {
    const slots = await getRescheduleAvailableSlots(token);
    return { status: "success", slots };
  } catch (error) {
    if (error instanceof AppError) return { status: "error", message: friendlyPublicMessage(error) };
    console.error("getRescheduleSlotsAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar os horários disponíveis." };
  }
}
