-- Identidade pública do agendamento. Aditiva. Aplicar ANTES de publicar o código.
-- public_host_name: nome mostrado ao visitante. Vazio = nome do responsável, exceto nomes genéricos de conta
-- ("Administrador"/"Admin"), que viram o nome da organização. As funções públicas passam a devolver nome e logo dela.
-- Rollback: reaplicar get_booking_type_public e get_booking_manage_context de 20270110100000_native_booking.sql;
--   drop function public.set_booking_type_host_name(text, text), public._booking_host_name(text, text, text);
--   alter table public.booking_types drop column public_host_name.

alter table public.booking_types add column public_host_name text check (length(public_host_name) <= 80);

create or replace function public._booking_host_name(p_public text, p_profile text, p_org text)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(nullif(trim(p_public), ''),
    case when lower(trim(coalesce(p_profile, ''))) in ('', 'administrador', 'administradora', 'administrator', 'admin') then p_org else p_profile end)
$$;
revoke execute on function public._booking_host_name(text, text, text) from public, anon, authenticated;

create or replace function public.get_booking_type_public(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'slug', t.slug, 'name', t.name, 'description', t.description, 'owner_profile_id', t.owner_profile_id,
    'owner_name', public._booking_host_name(t.public_host_name, p.name, o.name), 'organization_name', o.name, 'logo_url', o.logo_url,
    'duration_minutes', t.duration_minutes, 'weekly_hours', t.weekly_hours,
    'buffer_before_minutes', t.buffer_before_minutes, 'buffer_after_minutes', t.buffer_after_minutes,
    'min_notice_hours', t.min_notice_hours, 'max_days_ahead', t.max_days_ahead, 'slot_interval_minutes', t.slot_interval_minutes,
    'daily_limit', t.daily_limit, 'timezone', t.timezone, 'modality', t.modality, 'location', t.location, 'create_meet', t.create_meet,
    'exceptions', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'on_date', e.on_date, 'start_time', e.start_time, 'end_time', e.end_time))
                            from public.booking_type_exceptions e where e.booking_type_id = t.id), '[]'::jsonb))
  from public.booking_types t
  join public.profiles p on p.id = t.owner_profile_id
  join public.organizations o on o.id = t.organization_id
  where t.slug = p_slug and t.active
$$;
revoke execute on function public.get_booking_type_public(text) from public, anon, authenticated;
grant execute on function public.get_booking_type_public(text) to service_role;

create or replace function public.get_booking_manage_context(p_token_hash text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('booking_id', b.id, 'status', b.status, 'sync_status', b.sync_status, 'invitee_name', b.invitee_name,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'appointment_id', a.id, 'booking_type_slug', t.slug, 'meet_link', a.meet_link,
    'type_name', t.name, 'timezone', t.timezone, 'location', t.location, 'modality', t.modality,
    'owner_name', public._booking_host_name(t.public_host_name, p.name, o.name), 'organization_name', o.name, 'logo_url', o.logo_url)
  from public.public_bookings b
  join public.appointments a on a.id = b.appointment_id
  join public.booking_types t on t.id = b.booking_type_id
  join public.profiles p on p.id = t.owner_profile_id
  join public.organizations o on o.id = t.organization_id
  where b.manage_token_hash = p_token_hash
$$;
revoke execute on function public.get_booking_manage_context(text) from public, anon, authenticated;
grant execute on function public.get_booking_manage_context(text) to service_role;

create or replace function public.set_booking_type_host_name(p_slug text, p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid; v_role public.user_role;
begin
  select organization_id, role into v_org, v_role from public.profiles where id = auth.uid() and active;
  if v_org is null or v_role <> 'ADMIN' then perform public.raise_qarvon_error('QARVON_NO_ACCESS'); end if;
  update public.booking_types set public_host_name = nullif(left(trim(p_name), 80), '') where slug = p_slug and organization_id = v_org;
end $$;
revoke execute on function public.set_booking_type_host_name(text, text) from public, anon;
grant execute on function public.set_booking_type_host_name(text, text) to authenticated;

notify pgrst, 'reload schema';
