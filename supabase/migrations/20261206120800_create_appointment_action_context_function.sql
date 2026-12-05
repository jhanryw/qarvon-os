-- Contexto de um token de ação (cancelar/reagendar) — usado pela página
-- pública de reagendamento para calcular os novos horários disponíveis
-- sem expor o link de agendamento original (que já foi consumido).
create or replace function public.get_appointment_action_context(
  p_token_hash text
) returns table (
  appointment_id uuid,
  action public.appointment_action_kind,
  expires_at timestamptz,
  used_at timestamptz,
  organization_id uuid,
  owner_profile_id uuid,
  timezone text,
  weekly_hours jsonb,
  meeting_duration_minutes integer,
  buffer_minutes integer,
  min_notice_hours integer,
  max_days_ahead integer
)
language sql
security definer
set search_path = ''
as $$
  select
    t.appointment_id, t.action, t.expires_at, t.used_at,
    a.organization_id, a.owner_profile_id,
    r.timezone, r.weekly_hours, r.meeting_duration_minutes,
    r.buffer_minutes, r.min_notice_hours, r.max_days_ahead
  from public.appointment_action_tokens t
  join public.appointments a on a.id = t.appointment_id
  left join public.commercial_availability_rules r on r.organization_id = a.organization_id
  where t.token_hash = p_token_hash;
$$;

revoke execute on function public.get_appointment_action_context(text) from public;
revoke execute on function public.get_appointment_action_context(text) from authenticated;
revoke execute on function public.get_appointment_action_context(text) from service_role;
grant execute on function public.get_appointment_action_context(text) to anon;

-- Compromissos confirmados do mesmo responsável, exceto o próprio
-- (para não bloquear seu próprio horário atual no cálculo das novas
-- opções).
create or replace function public.get_reschedule_busy_slots(
  p_token_hash text,
  p_from timestamptz,
  p_to timestamptz
) returns table (starts_at timestamptz, ends_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select ap.starts_at, ap.ends_at
  from public.appointments ap
  join public.appointment_action_tokens t on t.token_hash = p_token_hash
  join public.appointments current_appt on current_appt.id = t.appointment_id
  where ap.owner_profile_id = current_appt.owner_profile_id
    and ap.id <> current_appt.id
    and ap.status = 'CONFIRMED'
    and ap.starts_at < p_to
    and ap.ends_at > p_from;
$$;

revoke execute on function public.get_reschedule_busy_slots(text, timestamptz, timestamptz) from public;
revoke execute on function public.get_reschedule_busy_slots(text, timestamptz, timestamptz) from authenticated;
revoke execute on function public.get_reschedule_busy_slots(text, timestamptz, timestamptz) from service_role;
grant execute on function public.get_reschedule_busy_slots(text, timestamptz, timestamptz) to anon;
