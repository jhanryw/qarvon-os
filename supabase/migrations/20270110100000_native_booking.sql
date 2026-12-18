-- Agendamento público NATIVO (substitui o Cal.com nos formulários).
-- Reutiliza appointments (a Agenda do OS), leads/pipeline e google_calendar_connections.
-- Acrescenta apenas: tipos de agendamento, exceções de disponibilidade, o registro público
-- da reserva (com estado de sincronização do Google), elo opaco sessão-do-formulário → agendamento
-- e trilha de eventos. Toda escrita pública passa por RPC security definer (service_role),
-- com a organização sempre derivada do registro, nunca de parâmetro.

create table public.booking_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  slug text not null,
  name text not null,
  description text,
  owner_profile_id uuid not null,
  duration_minutes integer not null default 30,
  weekly_hours jsonb not null default '{}'::jsonb,
  buffer_before_minutes integer not null default 0,
  buffer_after_minutes integer not null default 0,
  min_notice_hours integer not null default 12,
  max_days_ahead integer not null default 30,
  slot_interval_minutes integer not null default 30,
  daily_limit integer,
  timezone text not null default 'America/Sao_Paulo',
  modality text not null default 'ONLINE',
  location text,
  create_meet boolean not null default true,
  event_title_template text not null default 'Reunião Qarvon — {{invitee_name}}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_types_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  constraint booking_types_name_not_blank check (length(trim(name)) > 0),
  constraint booking_types_duration check (duration_minutes between 5 and 480),
  constraint booking_types_buffers check (buffer_before_minutes between 0 and 240 and buffer_after_minutes between 0 and 240),
  constraint booking_types_notice check (min_notice_hours between 0 and 720),
  constraint booking_types_horizon check (max_days_ahead between 1 and 365),
  constraint booking_types_interval check (slot_interval_minutes between 5 and 480),
  constraint booking_types_daily_limit check (daily_limit is null or daily_limit > 0),
  constraint booking_types_modality check (modality in ('ONLINE', 'IN_PERSON')),
  constraint booking_types_id_org_key unique (id, organization_id),
  constraint booking_types_owner_same_org foreign key (owner_profile_id, organization_id) references public.profiles (id, organization_id)
);
-- slug é global: o domínio público não conhece a organização.
create unique index booking_types_slug_key on public.booking_types (slug);
create trigger booking_types_set_updated_at before update on public.booking_types for each row execute function public.set_updated_at();

create table public.booking_type_exceptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  booking_type_id uuid not null,
  kind text not null,
  on_date date not null,
  start_time time,
  end_time time,
  note text,
  created_at timestamptz not null default now(),
  constraint booking_type_exceptions_kind check (kind in ('BLOCK', 'OVERRIDE')),
  constraint booking_type_exceptions_window check ((start_time is null) = (end_time is null) and (end_time is null or end_time > start_time)),
  constraint booking_type_exceptions_override_needs_hours check (kind <> 'OVERRIDE' or start_time is not null),
  constraint booking_type_exceptions_type_fk foreign key (booking_type_id, organization_id) references public.booking_types (id, organization_id) on delete cascade
);
create index booking_type_exceptions_type_idx on public.booking_type_exceptions (booking_type_id, on_date);

-- Link opaco entre a sessão concluída do formulário e a página de agendamento.
create table public.booking_session_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  booking_type_id uuid not null,
  form_session_id uuid not null,
  token_hash text not null,
  expires_at timestamptz not null,
  first_opened_at timestamptz,
  created_at timestamptz not null default now(),
  constraint booking_session_links_token_key unique (token_hash),
  constraint booking_session_links_type_fk foreign key (booking_type_id, organization_id) references public.booking_types (id, organization_id),
  constraint booking_session_links_session_fk foreign key (form_session_id) references public.form_sessions (id)
);
create index booking_session_links_session_idx on public.booking_session_links (form_session_id);

create table public.public_bookings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  booking_type_id uuid not null,
  appointment_id uuid not null,
  lead_id uuid not null,
  form_session_id uuid references public.form_sessions (id),
  invitee_name text not null,
  invitee_email text not null,
  invitee_phone text,
  status text not null default 'CONFIRMED',
  sync_status text not null default 'PENDING',
  sync_attempts integer not null default 0,
  sync_error text,
  last_sync_at timestamptz,
  reschedule_count integer not null default 0,
  rescheduled_at timestamptz,
  attribution jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  manage_token_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint public_bookings_status check (status in ('CONFIRMED', 'CANCELLED')),
  constraint public_bookings_sync_status check (sync_status in ('PENDING', 'SYNCED', 'FAILED', 'NOT_REQUIRED')),
  constraint public_bookings_idem_key unique (booking_type_id, idempotency_key),
  constraint public_bookings_manage_token_key unique (manage_token_hash),
  constraint public_bookings_appointment_key unique (appointment_id),
  constraint public_bookings_id_org_key unique (id, organization_id),
  constraint public_bookings_type_fk foreign key (booking_type_id, organization_id) references public.booking_types (id, organization_id),
  constraint public_bookings_appointment_fk foreign key (appointment_id, organization_id) references public.appointments (id, organization_id),
  constraint public_bookings_lead_fk foreign key (lead_id, organization_id) references public.leads (id, organization_id)
);
create index public_bookings_session_idx on public.public_bookings (form_session_id) where form_session_id is not null;
create index public_bookings_org_created_idx on public.public_bookings (organization_id, created_at desc);
create index public_bookings_sync_idx on public.public_bookings (organization_id, sync_status) where sync_status <> 'SYNCED';
create trigger public_bookings_set_updated_at before update on public.public_bookings for each row execute function public.set_updated_at();

create table public.public_booking_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  booking_id uuid not null,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint public_booking_events_booking_fk foreign key (booking_id, organization_id) references public.public_bookings (id, organization_id)
);
create index public_booking_events_booking_idx on public.public_booking_events (booking_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['booking_types', 'booking_type_exceptions', 'booking_session_links', 'public_bookings', 'public_booking_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy booking_types_select_own_org on public.booking_types for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy booking_type_exceptions_select_own_org on public.booking_type_exceptions for select to authenticated
  using (organization_id = public.current_profile_organization_id());
-- dados do convidado: quem opera o CRM
create policy public_bookings_crm_read on public.public_bookings for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN', 'SALES'));
create policy public_booking_events_crm_read on public.public_booking_events for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN', 'SALES'));
create policy booking_session_links_crm_read on public.booking_session_links for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN', 'SALES'));

-- Cancelamento/edição feitos no OS ou pelo visitante refletem no registro público.
create or replace function public._sync_booking_with_appointment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
    update public.public_bookings set status = 'CANCELLED' where appointment_id = new.id and status <> 'CANCELLED';
  elsif new.status = 'CONFIRMED' and (new.starts_at <> old.starts_at or new.ends_at <> old.ends_at) then
    update public.public_bookings set reschedule_count = reschedule_count + 1, rescheduled_at = now(), sync_status = 'PENDING'
      where appointment_id = new.id and status = 'CONFIRMED';
  end if;
  return new;
end $$;
revoke execute on function public._sync_booking_with_appointment() from public, anon, authenticated, service_role;
create trigger appointments_sync_booking after update of status, starts_at, ends_at on public.appointments
  for each row execute function public._sync_booking_with_appointment();

-- ---------------------------------------------------------------------------
-- Administração (ADMIN): tipos de agendamento
-- ---------------------------------------------------------------------------
create or replace function public.upsert_booking_type(p_id uuid, p_data jsonb, p_exceptions jsonb)
returns public.booking_types
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid; v_role public.user_role; v_row public.booking_types; v_owner uuid := (p_data->>'owner_profile_id')::uuid; v_e jsonb;
begin
  select organization_id, role into v_org, v_role from public.profiles where id = auth.uid() and active;
  if v_org is null or v_role <> 'ADMIN' then perform public.raise_qarvon_error('QARVON_NO_ACCESS'); end if;
  if not exists (select 1 from public.profiles where id = v_owner and organization_id = v_org and active) then
    perform public.raise_qarvon_error('QARVON_INVALID_OWNER');
  end if;

  if p_id is null then
    insert into public.booking_types (organization_id, slug, name, description, owner_profile_id, duration_minutes, weekly_hours,
        buffer_before_minutes, buffer_after_minutes, min_notice_hours, max_days_ahead, slot_interval_minutes, daily_limit,
        timezone, modality, location, create_meet, event_title_template, active)
      values (v_org, p_data->>'slug', p_data->>'name', nullif(p_data->>'description', ''), v_owner, (p_data->>'duration_minutes')::int,
        coalesce(p_data->'weekly_hours', '{}'::jsonb), (p_data->>'buffer_before_minutes')::int, (p_data->>'buffer_after_minutes')::int,
        (p_data->>'min_notice_hours')::int, (p_data->>'max_days_ahead')::int, (p_data->>'slot_interval_minutes')::int,
        nullif(p_data->>'daily_limit', '')::int, p_data->>'timezone', p_data->>'modality', nullif(p_data->>'location', ''),
        coalesce((p_data->>'create_meet')::boolean, true), coalesce(p_data->>'event_title_template', 'Reunião Qarvon — {{invitee_name}}'),
        coalesce((p_data->>'active')::boolean, true))
      returning * into v_row;
  else
    update public.booking_types set slug = p_data->>'slug', name = p_data->>'name', description = nullif(p_data->>'description', ''),
        owner_profile_id = v_owner, duration_minutes = (p_data->>'duration_minutes')::int, weekly_hours = coalesce(p_data->'weekly_hours', '{}'::jsonb),
        buffer_before_minutes = (p_data->>'buffer_before_minutes')::int, buffer_after_minutes = (p_data->>'buffer_after_minutes')::int,
        min_notice_hours = (p_data->>'min_notice_hours')::int, max_days_ahead = (p_data->>'max_days_ahead')::int,
        slot_interval_minutes = (p_data->>'slot_interval_minutes')::int, daily_limit = nullif(p_data->>'daily_limit', '')::int,
        timezone = p_data->>'timezone', modality = p_data->>'modality', location = nullif(p_data->>'location', ''),
        create_meet = coalesce((p_data->>'create_meet')::boolean, true),
        event_title_template = coalesce(p_data->>'event_title_template', event_title_template),
        active = coalesce((p_data->>'active')::boolean, true)
      where id = p_id and organization_id = v_org
      returning * into v_row;
    if v_row.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_TYPE_NOT_FOUND'); end if;
  end if;

  delete from public.booking_type_exceptions where booking_type_id = v_row.id;
  for v_e in select * from jsonb_array_elements(coalesce(p_exceptions, '[]'::jsonb)) loop
    insert into public.booking_type_exceptions (organization_id, booking_type_id, kind, on_date, start_time, end_time, note)
      values (v_org, v_row.id, v_e->>'kind', (v_e->>'on_date')::date, nullif(v_e->>'start_time', '')::time, nullif(v_e->>'end_time', '')::time, nullif(v_e->>'note', ''));
  end loop;
  return v_row;
end $$;
revoke execute on function public.upsert_booking_type(uuid, jsonb, jsonb) from public, anon, service_role;
grant execute on function public.upsert_booking_type(uuid, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Leitura pública (somente service_role: o servidor decide o que enviar ao navegador)
-- ---------------------------------------------------------------------------
create or replace function public.get_booking_type_public(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'slug', t.slug, 'name', t.name, 'description', t.description, 'owner_profile_id', t.owner_profile_id,
    'owner_name', p.name, 'duration_minutes', t.duration_minutes, 'weekly_hours', t.weekly_hours,
    'buffer_before_minutes', t.buffer_before_minutes, 'buffer_after_minutes', t.buffer_after_minutes,
    'min_notice_hours', t.min_notice_hours, 'max_days_ahead', t.max_days_ahead, 'slot_interval_minutes', t.slot_interval_minutes,
    'daily_limit', t.daily_limit, 'timezone', t.timezone, 'modality', t.modality, 'location', t.location, 'create_meet', t.create_meet,
    'exceptions', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'on_date', e.on_date, 'start_time', e.start_time, 'end_time', e.end_time))
                            from public.booking_type_exceptions e where e.booking_type_id = t.id), '[]'::jsonb))
  from public.booking_types t join public.profiles p on p.id = t.owner_profile_id
  where t.slug = p_slug and t.active
$$;
revoke execute on function public.get_booking_type_public(text) from public, anon, authenticated;
grant execute on function public.get_booking_type_public(text) to service_role;

-- Ocupação do responsável (somente intervalos: nenhum título ou descrição).
-- p_daily_counts: reservas confirmadas deste tipo no intervalo, para o limite diário.
create or replace function public.get_booking_busy(p_type_id uuid, p_from timestamptz, p_to timestamptz, p_exclude_appointment uuid default null)
returns table (starts_at timestamptz, ends_at timestamptz, is_type_booking boolean)
language sql stable security definer set search_path = ''
as $$
  select a.starts_at, a.ends_at, (b.id is not null and b.booking_type_id = p_type_id)
  from public.booking_types t
  join public.appointments a on a.owner_profile_id = t.owner_profile_id and a.organization_id = t.organization_id
  left join public.public_bookings b on b.appointment_id = a.id
  where t.id = p_type_id and a.status = 'CONFIRMED' and a.starts_at < p_to and a.ends_at > p_from
    and (p_exclude_appointment is null or a.id <> p_exclude_appointment)
$$;
revoke execute on function public.get_booking_busy(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.get_booking_busy(uuid, timestamptz, timestamptz, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Formulário concluído → link opaco para o tipo de agendamento configurado na versão
-- ---------------------------------------------------------------------------
create or replace function public.issue_booking_session_link(p_form_slug text, p_session_key text, p_token_hash text, p_expires_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_s public.form_sessions; v_cfg jsonb; v_type public.booking_types;
begin
  select s.* into v_s
    from public.form_sessions s
    join public.public_forms f on f.id = s.form_id and f.status = 'PUBLISHED'
    where f.slug = p_form_slug and s.session_key = p_session_key;
  if v_s.id is null then return null; end if;
  select config into v_cfg from public.public_form_versions where id = v_s.form_version_id;
  if v_s.qualification_status <> 'qualified' then return jsonb_build_object('error', 'not_qualified'); end if;
  if coalesce(v_cfg->'scheduling'->>'mode', 'external') <> 'native' or coalesce(v_cfg->'scheduling'->>'bookingType', '') = '' then
    return jsonb_build_object('error', 'not_native');
  end if;
  select * into v_type from public.booking_types
    where slug = v_cfg->'scheduling'->>'bookingType' and organization_id = v_s.organization_id and active;
  if v_type.id is null then return jsonb_build_object('error', 'booking_type_unavailable'); end if;
  insert into public.booking_session_links (organization_id, booking_type_id, form_session_id, token_hash, expires_at)
    values (v_s.organization_id, v_type.id, v_s.id, p_token_hash, p_expires_at);
  return jsonb_build_object('ok', true, 'booking_type_slug', v_type.slug);
end $$;
revoke execute on function public.issue_booking_session_link(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.issue_booking_session_link(text, text, text, timestamptz) to service_role;

-- Dados já fornecidos no formulário (só para o próprio portador do token opaco).
create or replace function public.get_booking_session_context(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_l public.booking_session_links; v_s public.form_sessions; v_lead public.leads; v_slug text; v_b public.public_bookings;
begin
  select * into v_l from public.booking_session_links where token_hash = p_token_hash and expires_at > now();
  if v_l.id is null then return null; end if;
  update public.booking_session_links set first_opened_at = coalesce(first_opened_at, now()) where id = v_l.id;
  select * into v_s from public.form_sessions where id = v_l.form_session_id;
  if v_s.lead_id is not null then select * into v_lead from public.leads where id = v_s.lead_id; end if;
  select slug into v_slug from public.booking_types where id = v_l.booking_type_id;
  select * into v_b from public.public_bookings where form_session_id = v_s.id and booking_type_id = v_l.booking_type_id and status = 'CONFIRMED' limit 1;
  return jsonb_build_object('booking_type_slug', v_slug,
    'name', coalesce(v_s.contact_name, v_lead.name), 'email', coalesce(v_s.answers->>'email', v_lead.email), 'phone', v_s.contact_whatsapp,
    'existing_manage_available', v_b.id is not null);
end $$;
revoke execute on function public.get_booking_session_context(text) from public, anon, authenticated;
grant execute on function public.get_booking_session_context(text) to service_role;

-- ---------------------------------------------------------------------------
-- Reserva atômica. A conferência de conflito acontece sob lock por responsável.
-- ---------------------------------------------------------------------------
create or replace function public._booking_slot_ok(p_type public.booking_types, p_starts timestamptz, p_ends timestamptz, p_exclude_appointment uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_day date := (p_starts at time zone p_type.timezone)::date; v_count integer;
begin
  if p_ends - p_starts <> make_interval(mins => p_type.duration_minutes) then return false; end if;
  if p_starts < now() + make_interval(hours => p_type.min_notice_hours) then return false; end if;
  if p_ends > now() + make_interval(days => p_type.max_days_ahead) then return false; end if;
  if exists (
    select 1 from public.appointments a
    where a.owner_profile_id = p_type.owner_profile_id and a.organization_id = p_type.organization_id and a.status = 'CONFIRMED'
      and (p_exclude_appointment is null or a.id <> p_exclude_appointment)
      and a.starts_at - make_interval(mins => p_type.buffer_before_minutes) < p_ends + make_interval(mins => p_type.buffer_after_minutes)
      and a.ends_at + make_interval(mins => p_type.buffer_after_minutes) > p_starts - make_interval(mins => p_type.buffer_before_minutes)
  ) then return false; end if;
  if p_type.daily_limit is not null then
    select count(*) into v_count from public.public_bookings b join public.appointments a on a.id = b.appointment_id
      where b.booking_type_id = p_type.id and b.status = 'CONFIRMED' and (p_exclude_appointment is null or a.id <> p_exclude_appointment)
        and (a.starts_at at time zone p_type.timezone)::date = v_day;
    if v_count >= p_type.daily_limit then return false; end if;
  end if;
  return true;
end $$;
revoke execute on function public._booking_slot_ok(public.booking_types, timestamptz, timestamptz, uuid) from public, anon, authenticated, service_role;

create or replace function public.create_public_booking(
  p_slug text, p_starts_at timestamptz, p_ends_at timestamptz, p_idempotency_key text, p_invitee jsonb,
  p_link_token_hash text, p_attribution jsonb, p_manage_token_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_type public.booking_types; v_existing public.public_bookings; v_link public.booking_session_links; v_session public.form_sessions;
  v_name text := trim(coalesce(p_invitee->>'name', '')); v_email text := lower(trim(coalesce(p_invitee->>'email', '')));
  v_phone text := nullif(trim(coalesce(p_invitee->>'phone', '')), ''); v_norm text; v_lead_id uuid; v_source uuid; v_lead public.leads;
  v_appt public.appointments; v_booking public.public_bookings; v_attr jsonb := coalesce(p_attribution, '{}'::jsonb);
  v_target public.pipeline_stages; v_cur_pos integer;
begin
  select * into v_type from public.booking_types where slug = p_slug and active;
  if v_type.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if;
  if length(coalesce(p_idempotency_key, '')) not between 8 and 100 then perform public.raise_qarvon_error('QARVON_INVALID_INPUT'); end if;

  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_type.owner_profile_id::text, 0));

  select * into v_existing from public.public_bookings where booking_type_id = v_type.id and idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    return jsonb_build_object('booking_id', v_existing.id, 'appointment_id', v_existing.appointment_id, 'lead_id', v_existing.lead_id,
      'duplicate', true, 'form_session_id', v_existing.form_session_id);
  end if;

  if v_name = '' or length(v_name) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if not public._booking_slot_ok(v_type, p_starts_at, p_ends_at, null) then
    perform public.raise_qarvon_error('QARVON_BOOKING_SLOT_UNAVAILABLE');
  end if;

  if p_link_token_hash is not null then
    select * into v_link from public.booking_session_links
      where token_hash = p_link_token_hash and expires_at > now() and booking_type_id = v_type.id and organization_id = v_type.organization_id;
    if v_link.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if;
    select * into v_session from public.form_sessions where id = v_link.form_session_id;
    v_lead_id := v_session.lead_id;
    v_attr := coalesce(v_session.attribution_first, '{}'::jsonb) || v_attr;
  end if;

  v_norm := public._normalize_whatsapp_br(v_phone);
  if v_lead_id is null then
    select l.id into v_lead_id from public.leads l join public.pipeline_stages ps on ps.id = l.stage_id
      where l.organization_id = v_type.organization_id and ps.stage_type = 'OPEN'
        and ((v_norm is not null and l.whatsapp_normalized = v_norm) or lower(l.email) = v_email)
      order by l.created_at desc limit 1;
  end if;
  if v_lead_id is null then
    insert into public.lead_sources (organization_id, name, active) values (v_type.organization_id, 'Agendamento online', true)
      on conflict (organization_id, name) do nothing;
    select id into v_source from public.lead_sources where organization_id = v_type.organization_id and name = 'Agendamento online';
    v_lead := public._create_lead_with_pipeline_core(v_type.organization_id, v_source, null, null,
      jsonb_strip_nulls(jsonb_build_object('name', v_name, 'whatsapp', v_phone, 'email', v_email, 'campaign', v_attr->>'utm_campaign')));
    v_lead_id := v_lead.id;
  else
    update public.leads set email = coalesce(email, v_email), last_intake_at = now() where id = v_lead_id;
  end if;

  insert into public.appointments (organization_id, title, description, starts_at, ends_at, location, owner_profile_id, lead_id, source)
    values (v_type.organization_id,
      replace(replace(v_type.event_title_template, '{{invitee_name}}', v_name), '{{lead_name}}', v_name),
      v_type.name || ' — agendado pelo link público do Qarvon OS.', p_starts_at, p_ends_at, v_type.location, v_type.owner_profile_id, v_lead_id, 'PUBLIC_BOOKING')
    returning * into v_appt;

  insert into public.public_bookings (organization_id, booking_type_id, appointment_id, lead_id, form_session_id, invitee_name, invitee_email,
      invitee_phone, attribution, idempotency_key, manage_token_hash, sync_status)
    values (v_type.organization_id, v_type.id, v_appt.id, v_lead_id, v_session.id, v_name, v_email, v_phone, v_attr, p_idempotency_key,
      p_manage_token_hash, 'PENDING')
    returning * into v_booking;
  insert into public.public_booking_events (organization_id, booking_id, kind, detail)
    values (v_type.organization_id, v_booking.id, 'CREATED', jsonb_build_object('starts_at', p_starts_at, 'ends_at', p_ends_at));

  -- Pipeline: só avança (nunca rebaixa) até "Reunião Agendada".
  select ps.* into v_target from public.pipeline_stages ps join public.leads l on l.pipeline_id = ps.pipeline_id
    where l.id = v_lead_id and ps.name = 'Reunião Agendada' and ps.active and ps.stage_type = 'OPEN';
  if v_target.id is not null then
    select cs.position into v_cur_pos from public.pipeline_stages cs join public.leads l on l.stage_id = cs.id where l.id = v_lead_id and cs.stage_type = 'OPEN';
    if v_cur_pos is not null and v_cur_pos < v_target.position then
      perform public._move_lead_to_stage_core(v_type.organization_id, v_lead_id, v_target.id, null);
    end if;
  end if;

  return jsonb_build_object('booking_id', v_booking.id, 'appointment_id', v_appt.id, 'lead_id', v_lead_id, 'duplicate', false,
    'form_session_id', v_session.id);
end $$;
revoke execute on function public.create_public_booking(text, timestamptz, timestamptz, text, jsonb, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_public_booking(text, timestamptz, timestamptz, text, jsonb, text, jsonb, text) to service_role;

-- Estado de sincronização com o Google (nunca afirma envio que não ocorreu).
create or replace function public.set_booking_sync(p_booking_id uuid, p_sync_status text, p_error text, p_google_event_id text, p_meet_link text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_b public.public_bookings;
begin
  if p_sync_status not in ('SYNCED', 'FAILED', 'NOT_REQUIRED', 'PENDING') then perform public.raise_qarvon_error('QARVON_INVALID_INPUT'); end if;
  update public.public_bookings set sync_status = p_sync_status, sync_attempts = sync_attempts + 1, last_sync_at = now(),
      sync_error = case when p_sync_status = 'SYNCED' then null else left(p_error, 300) end
    where id = p_booking_id returning * into v_b;
  if v_b.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_TYPE_NOT_FOUND'); end if;
  if p_google_event_id is not null then
    update public.appointments set google_event_id = p_google_event_id, meet_link = coalesce(p_meet_link, meet_link) where id = v_b.appointment_id;
  end if;
  insert into public.public_booking_events (organization_id, booking_id, kind, detail)
    values (v_b.organization_id, v_b.id, case when p_sync_status = 'SYNCED' then 'SYNC_OK' else 'SYNC_' || p_sync_status end,
      jsonb_build_object('error', left(p_error, 300)));
end $$;
revoke execute on function public.set_booking_sync(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.set_booking_sync(uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Gerenciamento pelo visitante (link reutilizável e opaco; vale até o fim da reunião)
-- ---------------------------------------------------------------------------
create or replace function public.get_booking_manage_context(p_token_hash text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('booking_id', b.id, 'status', b.status, 'sync_status', b.sync_status, 'invitee_name', b.invitee_name,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'appointment_id', a.id, 'booking_type_slug', t.slug, 'meet_link', a.meet_link,
    'type_name', t.name, 'timezone', t.timezone, 'location', t.location, 'modality', t.modality, 'owner_name', p.name)
  from public.public_bookings b
  join public.appointments a on a.id = b.appointment_id
  join public.booking_types t on t.id = b.booking_type_id
  join public.profiles p on p.id = t.owner_profile_id
  where b.manage_token_hash = p_token_hash
$$;
revoke execute on function public.get_booking_manage_context(text) from public, anon, authenticated;
grant execute on function public.get_booking_manage_context(text) to service_role;

create or replace function public.cancel_booking_by_manage_token(p_token_hash text, p_reason text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_b public.public_bookings; v_a public.appointments;
begin
  select * into v_b from public.public_bookings where manage_token_hash = p_token_hash for update;
  if v_b.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if;
  select * into v_a from public.appointments where id = v_b.appointment_id for update;
  if v_a.status = 'CANCELLED' then return jsonb_build_object('booking_id', v_b.id, 'already', true); end if;
  if v_a.starts_at <= now() then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if; -- reunião já iniciada: link expirado
  update public.appointments set status = 'CANCELLED', cancelled_at = now(), cancellation_reason = coalesce(left(p_reason, 500), 'CANCELLED_BY_INVITEE')
    where id = v_a.id;
  insert into public.public_booking_events (organization_id, booking_id, kind, detail) values (v_b.organization_id, v_b.id, 'CANCELLED', '{}'::jsonb);
  return jsonb_build_object('booking_id', v_b.id, 'already', false, 'appointment_id', v_a.id);
end $$;
revoke execute on function public.cancel_booking_by_manage_token(text, text) from public, anon, authenticated;
grant execute on function public.cancel_booking_by_manage_token(text, text) to service_role;

create or replace function public.reschedule_booking_by_manage_token(p_token_hash text, p_starts_at timestamptz, p_ends_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_b public.public_bookings; v_a public.appointments; v_type public.booking_types;
begin
  select * into v_b from public.public_bookings where manage_token_hash = p_token_hash;
  if v_b.id is null then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if;
  select * into v_type from public.booking_types where id = v_b.booking_type_id;
  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_type.owner_profile_id::text, 0));
  select * into v_b from public.public_bookings where id = v_b.id for update;
  select * into v_a from public.appointments where id = v_b.appointment_id for update;
  if v_a.status <> 'CONFIRMED' or v_b.status <> 'CONFIRMED' or v_a.starts_at <= now() then perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID'); end if;
  if not public._booking_slot_ok(v_type, p_starts_at, p_ends_at, v_a.id) then perform public.raise_qarvon_error('QARVON_BOOKING_SLOT_UNAVAILABLE'); end if;
  update public.appointments set starts_at = p_starts_at, ends_at = p_ends_at where id = v_a.id; -- o gatilho conta o reagendamento
  insert into public.public_booking_events (organization_id, booking_id, kind, detail)
    values (v_b.organization_id, v_b.id, 'RESCHEDULED', jsonb_build_object('from', v_a.starts_at, 'to', p_starts_at));
  return jsonb_build_object('booking_id', v_b.id, 'appointment_id', v_a.id);
end $$;
revoke execute on function public.reschedule_booking_by_manage_token(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.reschedule_booking_by_manage_token(text, timestamptz, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- Analytics do Forms: funil do agendamento nativo (ADMIN). Sem dado ≠ zero: o consumidor trata completed = 0 como indisponível.
-- ---------------------------------------------------------------------------
create or replace function public.forms_scheduling_funnel(p_from date, p_to date, p_form uuid, p_version uuid, p_source text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin();
begin
  return (
    with s as (
      select fs.id, fs.qualification_status from public.form_sessions fs
      where fs.organization_id = v_org and fs.started_at >= p_from and fs.started_at < (p_to + 1)
        and (p_form is null or fs.form_id = p_form) and (p_version is null or fs.form_version_id = p_version)
        and (p_source is null or fs.attribution_first->>'utm_source' = p_source)
    ), l as (
      select distinct on (form_session_id) form_session_id, first_opened_at
      from public.booking_session_links where form_session_id in (select id from s)
      order by form_session_id, first_opened_at nulls last
    ), b as (
      select form_session_id, bool_or(status = 'CONFIRMED') confirmed, true any_booking
      from public.public_bookings where form_session_id in (select id from s) group by form_session_id
    )
    select jsonb_build_object(
      'completed', count(*) filter (where s.qualification_status <> 'pending'),
      'forwarded', count(l.form_session_id),
      'opened', count(l.first_opened_at),
      'booked', count(*) filter (where b.any_booking),
      'confirmed', count(*) filter (where b.confirmed),
      'abandoned_before_open', count(*) filter (where l.form_session_id is not null and l.first_opened_at is null and b.any_booking is not true),
      'abandoned_after_open', count(*) filter (where l.first_opened_at is not null and b.any_booking is not true))
    from s left join l on l.form_session_id = s.id left join b on b.form_session_id = s.id
  );
end $$;
revoke execute on function public.forms_scheduling_funnel(date, date, uuid, uuid, text) from public, anon, service_role;
grant execute on function public.forms_scheduling_funnel(date, date, uuid, uuid, text) to authenticated;

-- Rate limit compartilhado entre instâncias (janela fixa). Só service_role; sem dados pessoais
-- (a chave é "rota:hash-do-ip" montada pelo servidor).
create table if not exists public.public_rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table public.public_rate_limits enable row level security;
revoke all on public.public_rate_limits from public, anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_max int, p_window_seconds int default 60)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); v_hits int;
begin
  if p_key is null or length(p_key) > 120 or p_max < 1 then raise exception 'QARVON_INVALID_INPUT'; end if;
  insert into public.public_rate_limits as r (key, window_start, hits) values (p_key, v_w, 1)
    on conflict (key, window_start) do update set hits = r.hits + 1 returning r.hits into v_hits;
  if random() < 0.01 then delete from public.public_rate_limits where window_start < now() - interval '1 hour'; end if;
  return v_hits <= p_max;
end $$;
revoke execute on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;
