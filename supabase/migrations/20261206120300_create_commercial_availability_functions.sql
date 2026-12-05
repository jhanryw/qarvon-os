-- RPC de configuração da disponibilidade comercial — restrita a ADMIN,
-- mesmo padrão de upsert_meta_marketing_integration.
create or replace function public.upsert_commercial_availability_rules(
  p_responsible_profile_id uuid,
  p_timezone text,
  p_weekly_hours jsonb,
  p_meeting_duration_minutes integer,
  p_buffer_minutes integer,
  p_min_notice_hours integer,
  p_max_days_ahead integer,
  p_event_title_template text
) returns public.commercial_availability_rules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
  v_organization_id uuid;
  v_profile_active boolean;
  v_profile_role public.user_role;
  v_row public.commercial_availability_rules;
begin
  select organization_id, profiles.active, role
    into v_organization_id, v_profile_active, v_profile_role
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not v_profile_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;
  if v_profile_role <> 'ADMIN' then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_responsible_profile_id and organization_id = v_organization_id
  ) then
    perform public.raise_qarvon_error('QARVON_INVALID_OWNER');
  end if;

  insert into public.commercial_availability_rules (
    organization_id, responsible_profile_id, timezone, weekly_hours,
    meeting_duration_minutes, buffer_minutes, min_notice_hours,
    max_days_ahead, event_title_template
  ) values (
    v_organization_id, p_responsible_profile_id,
    coalesce(p_timezone, 'America/Sao_Paulo'), coalesce(p_weekly_hours, '{}'::jsonb),
    coalesce(p_meeting_duration_minutes, 30), coalesce(p_buffer_minutes, 0),
    coalesce(p_min_notice_hours, 12), coalesce(p_max_days_ahead, 30),
    coalesce(p_event_title_template, 'Reunião com {{lead_name}}')
  )
  on conflict (organization_id) do update
    set responsible_profile_id = excluded.responsible_profile_id,
        timezone = excluded.timezone,
        weekly_hours = excluded.weekly_hours,
        meeting_duration_minutes = excluded.meeting_duration_minutes,
        buffer_minutes = excluded.buffer_minutes,
        min_notice_hours = excluded.min_notice_hours,
        max_days_ahead = excluded.max_days_ahead,
        event_title_template = excluded.event_title_template
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.upsert_commercial_availability_rules(
  uuid, text, jsonb, integer, integer, integer, integer, text
) from public;
revoke execute on function public.upsert_commercial_availability_rules(
  uuid, text, jsonb, integer, integer, integer, integer, text
) from anon;
revoke execute on function public.upsert_commercial_availability_rules(
  uuid, text, jsonb, integer, integer, integer, integer, text
) from service_role;
grant execute on function public.upsert_commercial_availability_rules(
  uuid, text, jsonb, integer, integer, integer, integer, text
) to authenticated;
