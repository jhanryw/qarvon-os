import { z } from "zod";

export const createAppointmentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  location: z.string().trim().max(300).optional().nullable(),
  ownerProfileId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  attendeeProfileIds: z.array(z.string().uuid()).optional(),
});

export const updateAppointmentSchema = createAppointmentSchema.extend({
  appointmentId: z.string().uuid(),
});

export const cancelAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
  reason: z.string().trim().max(500).optional().nullable(),
});

const timeRangeSchema = z.tuple([
  z.string().regex(/^\d{2}:\d{2}$/),
  z.string().regex(/^\d{2}:\d{2}$/),
]);

export const availabilityRulesSchema = z.object({
  responsibleProfileId: z.string().uuid(),
  timezone: z.string().trim().min(1).max(100),
  weeklyHours: z.record(z.string(), z.array(timeRangeSchema)),
  meetingDurationMinutes: z.coerce.number().int().positive().max(480),
  bufferMinutes: z.coerce.number().int().min(0).max(240),
  minNoticeHours: z.coerce.number().int().min(0).max(720),
  maxDaysAhead: z.coerce.number().int().positive().max(365),
  eventTitleTemplate: z.string().trim().min(1).max(200),
});

export const issueBookingLinkSchema = z.object({
  leadId: z.string().uuid(),
});
