// Tipagem local mínima para appointments/appointment_attendees/
// google_calendar_connections/commercial_availability_rules — mesmo
// padrão de lib/proposals/queries.ts: tabelas novas (migrations
// 20261206120000-120700), ainda não presentes em types/database.ts
// (regen pendente, fora de escopo desta etapa).

export type AppointmentStatus = "CONFIRMED" | "CANCELLED";
export type AppointmentSource = "INTERNAL" | "PUBLIC_BOOKING";

export interface Appointment {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  location: string | null;
  meet_link: string | null;
  owner_profile_id: string | null;
  google_event_id: string | null;
  client_id: string | null;
  lead_id: string | null;
  source: AppointmentSource;
  status: AppointmentStatus;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  rescheduled_from_appointment_id: string | null;
  created_by_profile_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppointmentAttendee {
  appointment_id: string;
  profile_id: string;
}

export interface GoogleCalendarConnection {
  profile_id: string;
  organization_id: string;
  google_email: string | null;
  calendar_id: string;
  connected_at: string;
  revoked_at: string | null;
  last_auth_error_at: string | null;
}

export interface WeeklyHours {
  [weekday: string]: [string, string][];
}

export interface CommercialAvailabilityRules {
  organization_id: string;
  responsible_profile_id: string;
  timezone: string;
  weekly_hours: WeeklyHours;
  meeting_duration_minutes: number;
  buffer_minutes: number;
  min_notice_hours: number;
  max_days_ahead: number;
  event_title_template: string;
}
