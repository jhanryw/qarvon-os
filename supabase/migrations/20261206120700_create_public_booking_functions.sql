-- RPCs do fluxo de agendamento público — chamadas sem sessão autenticada
-- (role "anon"), sempre identificando "quem é" através de um token opaco
-- cujo hash já vem calculado do TypeScript (lib/scheduling/tokens.ts,
-- HMAC-SHA256 com INTEGRATION_TOKEN_PEPPER — nunca o pepper nem o token em
-- texto puro chegam ao banco). Mesmo princípio de
-- create_lead_from_integration (M1.1): "quem sou eu" vem da credencial/
-- token, nunca de organization_id enviado pelo client.

-- Emitido pelo CRM (server action autenticada) depois que um lead é
-- qualificado — quem chama é sempre um usuário autenticado desta
-- organização, por isso SECURITY DEFINER aqui só serve para resolver
-- organization_id a partir do lead, não para elevar privilégio de anon.
create or replace function public.create_public_booking_link(
  p_lead_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
  v_organization_id uuid;
  v_lead_organization_id uuid;
  v_id uuid;
begin
  select organization_id into v_organization_id from public.profiles where id = v_profile_id;
  if v_organization_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select organization_id into v_lead_organization_id from public.leads where id = p_lead_id;
  if v_lead_organization_id is null or v_lead_organization_id <> v_organization_id then
    perform public.raise_qarvon_error('QARVON_LEAD_NOT_FOUND');
  end if;

  insert into public.public_booking_links (organization_id, lead_id, token_hash, expires_at)
  values (v_organization_id, p_lead_id, p_token_hash, p_expires_at)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_public_booking_link(uuid, text, timestamptz) from public;
revoke execute on function public.create_public_booking_link(uuid, text, timestamptz) from anon;
revoke execute on function public.create_public_booking_link(uuid, text, timestamptz) from service_role;
grant execute on function public.create_public_booking_link(uuid, text, timestamptz) to authenticated;

-- Lido pela página pública ao abrir o link — nunca devolve dados pessoais
-- do lead (só o primeiro nome, para personalizar a tela, conforme
-- "identificador seguro... sem exposição de dados pessoais na URL": o
-- nome aqui vem de uma chamada de servidor pós-resolução do token, nunca
-- da própria URL).
create or replace function public.get_public_booking_link_context(
  p_token_hash text
) returns table (
  link_id uuid,
  organization_id uuid,
  lead_id uuid,
  lead_name text,
  status public.public_booking_link_status,
  expires_at timestamptz,
  responsible_profile_id uuid,
  timezone text,
  weekly_hours jsonb,
  meeting_duration_minutes integer,
  buffer_minutes integer,
  min_notice_hours integer,
  max_days_ahead integer,
  event_title_template text
)
language sql
security definer
set search_path = ''
as $$
  select
    l.id, l.organization_id, l.lead_id, ld.name,
    l.status, l.expires_at,
    r.responsible_profile_id, r.timezone, r.weekly_hours,
    r.meeting_duration_minutes, r.buffer_minutes, r.min_notice_hours,
    r.max_days_ahead, r.event_title_template
  from public.public_booking_links l
  join public.leads ld on ld.id = l.lead_id
  left join public.commercial_availability_rules r on r.organization_id = l.organization_id
  where l.token_hash = p_token_hash;
$$;

revoke execute on function public.get_public_booking_link_context(text) from public;
revoke execute on function public.get_public_booking_link_context(text) from authenticated;
revoke execute on function public.get_public_booking_link_context(text) from service_role;
grant execute on function public.get_public_booking_link_context(text) to anon;

-- Compromissos já confirmados do responsável num intervalo — usado pela
-- página pública para excluir horários ocupados (combinado, no
-- TypeScript, com a free/busy real do Google Calendar — esta RPC só cobre
-- o que o próprio Qarvon OS já agendou).
create or replace function public.get_public_booking_busy_slots(
  p_token_hash text,
  p_from timestamptz,
  p_to timestamptz
) returns table (starts_at timestamptz, ends_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select a.starts_at, a.ends_at
  from public.appointments a
  join public.public_booking_links l on l.token_hash = p_token_hash
  join public.commercial_availability_rules r on r.organization_id = l.organization_id
  where a.owner_profile_id = r.responsible_profile_id
    and a.status = 'CONFIRMED'
    and a.starts_at < p_to
    and a.ends_at > p_from;
$$;

revoke execute on function public.get_public_booking_busy_slots(text, timestamptz, timestamptz) from public;
revoke execute on function public.get_public_booking_busy_slots(text, timestamptz, timestamptz) from authenticated;
revoke execute on function public.get_public_booking_busy_slots(text, timestamptz, timestamptz) from service_role;
grant execute on function public.get_public_booking_busy_slots(text, timestamptz, timestamptz) to anon;

-- Confirma o agendamento: valida o link (PENDING, não expirado), reconfere
-- conflito dentro da mesma transação da função (check-then-insert atômico,
-- ver nota no topo da migration anterior) e marca o link como USED. O
-- evento real no Google Calendar/Meet é criado DEPOIS, pelo TypeScript
-- (lib/scheduling/public-booking.ts), que então chama
-- set_appointment_google_event para preencher google_event_id/meet_link —
-- ver essa função abaixo para o tratamento de falha parcial.
create or replace function public.book_public_appointment(
  p_token_hash text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.public_booking_links;
  v_rule public.commercial_availability_rules;
  v_row public.appointments;
begin
  select * into v_link from public.public_booking_links
    where token_hash = p_token_hash
    for update;

  if v_link.id is null then
    perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID');
  end if;
  if v_link.status <> 'PENDING' or v_link.expires_at < now() then
    perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID');
  end if;

  select * into v_rule from public.commercial_availability_rules
    where organization_id = v_link.organization_id;
  if v_rule.organization_id is null then
    perform public.raise_qarvon_error('QARVON_BOOKING_SLOT_UNAVAILABLE');
  end if;

  if exists (
    select 1 from public.appointments
    where owner_profile_id = v_rule.responsible_profile_id
      and status = 'CONFIRMED'
      and starts_at < p_ends_at
      and ends_at > p_starts_at
  ) then
    perform public.raise_qarvon_error('QARVON_BOOKING_SLOT_UNAVAILABLE');
  end if;

  insert into public.appointments (
    organization_id, title, starts_at, ends_at,
    owner_profile_id, lead_id, source, created_by_profile_id
  ) values (
    v_link.organization_id,
    replace(coalesce(v_rule.event_title_template, 'Reunião com {{lead_name}}'), '{{lead_name}}',
      (select name from public.leads where id = v_link.lead_id)),
    p_starts_at, p_ends_at,
    v_rule.responsible_profile_id, v_link.lead_id, 'PUBLIC_BOOKING', null
  ) returning * into v_row;

  update public.public_booking_links
    set status = 'USED', appointment_id = v_row.id
    where id = v_link.id;

  return v_row;
end;
$$;

revoke execute on function public.book_public_appointment(text, timestamptz, timestamptz) from public;
revoke execute on function public.book_public_appointment(text, timestamptz, timestamptz) from authenticated;
revoke execute on function public.book_public_appointment(text, timestamptz, timestamptz) from service_role;
grant execute on function public.book_public_appointment(text, timestamptz, timestamptz) to anon;

-- Preenche o evento do Google depois de criado (sempre por service_role,
-- chamado pelo mesmo request de book_public_appointment, imediatamente
-- após o insert acima ter sucesso). Falha parcial: se a criação no Google
-- falhar DEPOIS do commit de book_public_appointment, o appointment já
-- existe sem google_event_id — lib/scheduling/public-booking.ts trata
-- isso retornando sucesso ao lead mesmo assim (o compromisso existe e
-- bloqueia o horário) e registra o erro para reconciliação manual, nunca
-- deixando o lead sem confirmação por causa de uma falha do lado do
-- Google (CLAUDE.md §12 — não mascarar, mas também não travar o fluxo
-- principal por uma falha de uma integração externa).
create or replace function public.set_appointment_google_event(
  p_appointment_id uuid,
  p_google_event_id text,
  p_meet_link text
) returns void
language sql
security definer
set search_path = ''
as $$
  update public.appointments
    set google_event_id = p_google_event_id, meet_link = p_meet_link
    where id = p_appointment_id;
$$;

revoke execute on function public.set_appointment_google_event(uuid, text, text) from public;
revoke execute on function public.set_appointment_google_event(uuid, text, text) from anon;
revoke execute on function public.set_appointment_google_event(uuid, text, text) from authenticated;
grant execute on function public.set_appointment_google_event(uuid, text, text) to service_role;

-- Tokens de ação (cancelar/reagendar) enviados por e-mail.
create or replace function public.create_appointment_action_token(
  p_appointment_id uuid,
  p_action public.appointment_action_kind,
  p_token_hash text,
  p_expires_at timestamptz
) returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.appointment_action_tokens (organization_id, appointment_id, action, token_hash, expires_at)
  select a.organization_id, a.id, p_action, p_token_hash, p_expires_at
  from public.appointments a
  where a.id = p_appointment_id
  returning id;
$$;

revoke execute on function public.create_appointment_action_token(uuid, public.appointment_action_kind, text, timestamptz) from public;
revoke execute on function public.create_appointment_action_token(uuid, public.appointment_action_kind, text, timestamptz) from anon;
revoke execute on function public.create_appointment_action_token(uuid, public.appointment_action_kind, text, timestamptz) from authenticated;
grant execute on function public.create_appointment_action_token(uuid, public.appointment_action_kind, text, timestamptz) to service_role;

-- Cancelamento via link de e-mail (sem sessão) — token de uso único.
create or replace function public.cancel_appointment_by_token(
  p_token_hash text
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token public.appointment_action_tokens;
  v_row public.appointments;
begin
  select * into v_token from public.appointment_action_tokens
    where token_hash = p_token_hash and action = 'CANCEL'
    for update;

  if v_token.id is null or v_token.used_at is not null or v_token.expires_at < now() then
    perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID');
  end if;

  update public.appointment_action_tokens set used_at = now() where id = v_token.id;

  update public.appointments set
    status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'CANCELLED_BY_LEAD'
  where id = v_token.appointment_id and status = 'CONFIRMED'
  returning * into v_row;

  if v_row.id is null then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_NOT_FOUND');
  end if;

  return v_row;
end;
$$;

revoke execute on function public.cancel_appointment_by_token(text) from public;
revoke execute on function public.cancel_appointment_by_token(text) from authenticated;
revoke execute on function public.cancel_appointment_by_token(text) from service_role;
grant execute on function public.cancel_appointment_by_token(text) to anon;

-- Reagendamento via link de e-mail: cancela o atual (reason
-- 'RESCHEDULED') e cria um novo apontando para ele, mesmo check de
-- conflito de book_public_appointment.
create or replace function public.reschedule_appointment_by_token(
  p_token_hash text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token public.appointment_action_tokens;
  v_existing public.appointments;
  v_row public.appointments;
begin
  select * into v_token from public.appointment_action_tokens
    where token_hash = p_token_hash and action = 'RESCHEDULE'
    for update;

  if v_token.id is null or v_token.used_at is not null or v_token.expires_at < now() then
    perform public.raise_qarvon_error('QARVON_BOOKING_LINK_INVALID');
  end if;

  select * into v_existing from public.appointments
    where id = v_token.appointment_id and status = 'CONFIRMED';
  if v_existing.id is null then
    perform public.raise_qarvon_error('QARVON_APPOINTMENT_NOT_FOUND');
  end if;

  if exists (
    select 1 from public.appointments
    where owner_profile_id = v_existing.owner_profile_id
      and id <> v_existing.id
      and status = 'CONFIRMED'
      and starts_at < p_ends_at
      and ends_at > p_starts_at
  ) then
    perform public.raise_qarvon_error('QARVON_BOOKING_SLOT_UNAVAILABLE');
  end if;

  update public.appointment_action_tokens set used_at = now() where id = v_token.id;

  update public.appointments set
    status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'RESCHEDULED'
  where id = v_existing.id;

  insert into public.appointments (
    organization_id, title, starts_at, ends_at,
    owner_profile_id, lead_id, source, rescheduled_from_appointment_id
  ) values (
    v_existing.organization_id, v_existing.title, p_starts_at, p_ends_at,
    v_existing.owner_profile_id, v_existing.lead_id, 'PUBLIC_BOOKING', v_existing.id
  ) returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.reschedule_appointment_by_token(text, timestamptz, timestamptz) from public;
revoke execute on function public.reschedule_appointment_by_token(text, timestamptz, timestamptz) from authenticated;
revoke execute on function public.reschedule_appointment_by_token(text, timestamptz, timestamptz) from service_role;
grant execute on function public.reschedule_appointment_by_token(text, timestamptz, timestamptz) to anon;
