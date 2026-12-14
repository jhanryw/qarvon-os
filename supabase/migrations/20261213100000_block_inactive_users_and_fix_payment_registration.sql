-- Masterplan 2027, B02 + B05/B06 (docs/2027-IMPLEMENTATION-BACKLOG.md).
--
-- B02: usuário desativado deixa de ler/escrever mesmo com sessão ainda válida.
--  * current_profile_organization_id() passa a exigir profiles.active — todas as
--    policies de RLS por organização dependem dela.
--  * O próprio profile continua legível (só ele), para a aplicação mostrar
--    "usuário inativo" em vez de "sem vínculo".
--  * 4 RPCs SECURITY DEFINER liam profiles sem checar active.
-- Rotinas com service_role não são afetadas (ignoram RLS e não usam auth.uid()).
--
-- B05/B06: register_*_payment somava pagamentos estornados ao total pago (após um
-- estorno não era possível registrar o pagamento correto) e aceitava conta
-- financeira inativa (decisão D6).
--
-- Só altera funções e policies; nenhum dado é modificado.
-- Rollback: supabase/maintenance/rollback_20261213100000.sql

create or replace function public.current_profile_organization_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select organization_id
  from public.profiles
  where id = auth.uid() and active;
$$;

create policy profiles_select_self
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

create or replace function public.disconnect_google_calendar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
begin
  if v_profile_id is null or not exists (
    select 1 from public.profiles where id = v_profile_id and active
  ) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  delete from public.google_calendar_secrets where profile_id = v_profile_id;

  update public.google_calendar_connections
    set revoked_at = now()
    where profile_id = v_profile_id;
end;
$$;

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
    from public.profiles where id = v_profile_id and active;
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
    from public.profiles where id = v_profile_id and active;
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
  select organization_id into v_organization_id from public.profiles where id = v_profile_id and active;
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

create or replace function public.register_receivable_payment(
  p_receivable_id uuid,
  p_financial_account_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_note text
) returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_org_id uuid;
  v_receivable public.receivables;
  v_total_paid numeric;
  v_row public.receivables;
begin
  select organization_id into v_caller_org_id
    from public.profiles where id = auth.uid() and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_amount is null or p_amount <= 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_receivable
    from public.receivables
    where id = p_receivable_id and organization_id = v_caller_org_id
    for update;
  if v_receivable.id is null then
    perform public.raise_qarvon_error('QARVON_RECEIVABLE_NOT_FOUND');
  end if;
  if v_receivable.status = 'CANCELLED' then
    perform public.raise_qarvon_error('QARVON_RECEIVABLE_CANCELLED');
  end if;

  if not exists (
    select 1 from public.financial_accounts
    where id = p_financial_account_id and organization_id = v_caller_org_id and active
  ) then
    perform public.raise_qarvon_error('QARVON_ACCOUNT_INACTIVE');
  end if;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.receivable_payments
    where receivable_id = p_receivable_id and reversed_at is null;

  if v_total_paid + p_amount > v_receivable.amount + 0.01 then
    perform public.raise_qarvon_error('QARVON_PAYMENT_EXCEEDS_AMOUNT');
  end if;

  insert into public.receivable_payments
    (organization_id, receivable_id, financial_account_id, amount, paid_at, note)
  values
    (v_caller_org_id, p_receivable_id, p_financial_account_id, p_amount, p_paid_at, p_note);

  update public.receivables
    set status = case
      when v_total_paid + p_amount >= amount - 0.01 then 'PAID'::public.receivable_status
      else 'PARTIALLY_PAID'::public.receivable_status
    end
    where id = p_receivable_id
    returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.register_payable_payment(
  p_payable_id uuid,
  p_financial_account_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_note text
) returns public.payables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_org_id uuid;
  v_payable public.payables;
  v_total_paid numeric;
  v_row public.payables;
begin
  select organization_id into v_caller_org_id
    from public.profiles where id = auth.uid() and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_amount is null or p_amount <= 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_payable
    from public.payables
    where id = p_payable_id and organization_id = v_caller_org_id
    for update;
  if v_payable.id is null then
    perform public.raise_qarvon_error('QARVON_PAYABLE_NOT_FOUND');
  end if;
  if v_payable.status = 'CANCELLED' then
    perform public.raise_qarvon_error('QARVON_PAYABLE_CANCELLED');
  end if;

  if not exists (
    select 1 from public.financial_accounts
    where id = p_financial_account_id and organization_id = v_caller_org_id and active
  ) then
    perform public.raise_qarvon_error('QARVON_ACCOUNT_INACTIVE');
  end if;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.payable_payments
    where payable_id = p_payable_id and reversed_at is null;

  if v_total_paid + p_amount > v_payable.amount + 0.01 then
    perform public.raise_qarvon_error('QARVON_PAYMENT_EXCEEDS_AMOUNT');
  end if;

  insert into public.payable_payments
    (organization_id, payable_id, financial_account_id, amount, paid_at, note)
  values
    (v_caller_org_id, p_payable_id, p_financial_account_id, p_amount, p_paid_at, p_note);

  update public.payables
    set status = case
      when v_total_paid + p_amount >= amount - 0.01 then 'PAID'::public.payable_status
      else 'PARTIALLY_PAID'::public.payable_status
    end
    where id = p_payable_id
    returning * into v_row;

  return v_row;
end;
$$;
