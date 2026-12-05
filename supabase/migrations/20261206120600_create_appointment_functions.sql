-- RPCs da agenda (interna e pública). Todas rodam dentro de uma única
-- chamada de função = uma única transação Postgres — o check de conflito
-- e o insert do compromisso são atômicos entre si (não existe janela onde
-- outra chamada concorrente veja um estado intermediário), suficiente para
-- a escala de uma agência de 3 pessoas sem precisar de lock explícito ou
-- de uma exclusion constraint com btree_gist (CLAUDE.md §14/§17).

-- Compromisso interno — qualquer integrante autenticado da organização.
create or replace function public.create_internal_appointment(
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_location text,
  p_owner_profile_id uuid,
  p_client_id uuid,
  p_attendee_profile_ids uuid[]
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
  v_organization_id uuid;
  v_profile_active boolean;
  v_row public.appointments;
  v_attendee uuid;
begin
  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not v_profile_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_title is null or length(trim(p_title)) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_ends_at <= p_starts_at then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  if p_owner_profile_id is not null and exists (
    select 1 from public.appointments
    where owner_profile_id = p_owner_profile_id
      and status = 'CONFIRMED'
      and starts_at < p_ends_at
      and ends_at > p_starts_at
  ) then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_CONFLICT');
  end if;

  insert into public.appointments (
    organization_id, title, description, starts_at, ends_at, location,
    owner_profile_id, client_id, source, created_by_profile_id
  ) values (
    v_organization_id, p_title, p_description, p_starts_at, p_ends_at, p_location,
    p_owner_profile_id, p_client_id, 'INTERNAL', v_profile_id
  ) returning * into v_row;

  if p_attendee_profile_ids is not null then
    foreach v_attendee in array p_attendee_profile_ids loop
      insert into public.appointment_attendees (appointment_id, profile_id, organization_id)
      values (v_row.id, v_attendee, v_organization_id)
      on conflict do nothing;
    end loop;
  end if;

  return v_row;
end;
$$;

revoke execute on function public.create_internal_appointment(
  text, text, timestamptz, timestamptz, text, uuid, uuid, uuid[]
) from public;
revoke execute on function public.create_internal_appointment(
  text, text, timestamptz, timestamptz, text, uuid, uuid, uuid[]
) from anon;
revoke execute on function public.create_internal_appointment(
  text, text, timestamptz, timestamptz, text, uuid, uuid, uuid[]
) from service_role;
grant execute on function public.create_internal_appointment(
  text, text, timestamptz, timestamptz, text, uuid, uuid, uuid[]
) to authenticated;

-- Edição de horário/dados básicos de um compromisso interno (não usada
-- para os criados por PUBLIC_BOOKING — esses só mudam via
-- reschedule_public_appointment, para manter o Google Event/e-mails
-- consistentes com o fluxo público).
create or replace function public.update_internal_appointment(
  p_appointment_id uuid,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_location text,
  p_owner_profile_id uuid,
  p_client_id uuid
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
  v_organization_id uuid;
  v_existing public.appointments;
  v_row public.appointments;
begin
  select organization_id into v_organization_id
    from public.profiles where id = v_profile_id;
  if v_organization_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select * into v_existing from public.appointments
    where id = p_appointment_id and organization_id = v_organization_id
    for update;
  if v_existing.id is null then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_NOT_FOUND');
  end if;
  if v_existing.source = 'PUBLIC_BOOKING' then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_ends_at <= p_starts_at then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  if p_owner_profile_id is not null and exists (
    select 1 from public.appointments
    where owner_profile_id = p_owner_profile_id
      and id <> p_appointment_id
      and status = 'CONFIRMED'
      and starts_at < p_ends_at
      and ends_at > p_starts_at
  ) then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_CONFLICT');
  end if;

  update public.appointments set
    title = p_title,
    description = p_description,
    starts_at = p_starts_at,
    ends_at = p_ends_at,
    location = p_location,
    owner_profile_id = p_owner_profile_id,
    client_id = p_client_id
  where id = p_appointment_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.update_internal_appointment(
  uuid, text, text, timestamptz, timestamptz, text, uuid, uuid
) from public;
revoke execute on function public.update_internal_appointment(
  uuid, text, text, timestamptz, timestamptz, text, uuid, uuid
) from anon;
revoke execute on function public.update_internal_appointment(
  uuid, text, text, timestamptz, timestamptz, text, uuid, uuid
) from service_role;
grant execute on function public.update_internal_appointment(
  uuid, text, text, timestamptz, timestamptz, text, uuid, uuid
) to authenticated;

create or replace function public.cancel_appointment(
  p_appointment_id uuid,
  p_reason text
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
  v_organization_id uuid;
  v_row public.appointments;
begin
  select organization_id into v_organization_id
    from public.profiles where id = v_profile_id;
  if v_organization_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  update public.appointments set
    status = 'CANCELLED',
    cancelled_at = now(),
    cancellation_reason = p_reason
  where id = p_appointment_id and organization_id = v_organization_id and status = 'CONFIRMED'
  returning * into v_row;

  if v_row.id is null then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_NOT_FOUND');
  end if;

  return v_row;
end;
$$;

revoke execute on function public.cancel_appointment(uuid, text) from public;
revoke execute on function public.cancel_appointment(uuid, text) from anon;
revoke execute on function public.cancel_appointment(uuid, text) from service_role;
grant execute on function public.cancel_appointment(uuid, text) to authenticated;
