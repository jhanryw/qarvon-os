-- Gestão de serviços durante o relacionamento: encerrar e alterar valor SEM sobrescrever
-- histórico. Alterar valor encerra a linha atual no dia anterior e cria uma nova linha
-- (novo valor a partir da data de vigência) — MRR por datas continua correto e a linha
-- antiga nunca muda de valor. Cada operação gera um evento auditável.
-- Efeitos: não cancela nem altera cobranças (receivables) já geradas; contratos assinados
-- não são modificados (registre aditivo em Contratos). Execute 1x.
-- Pré-validação: select to_regclass('public.client_service_events');  -- nulo
-- Recuperação: supabase/maintenance/rollback_20270106100000.sql
do $$ begin
  if to_regclass('public.client_service_events') is not null then
    raise exception 'client_service_events já existe; verifique antes de continuar.';
  end if;
end $$;

create table public.client_service_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  client_service_id uuid not null,
  related_service_id uuid,            -- nova linha criada por CHANGE_AMOUNT
  action text not null check (action in ('ENDED','AMOUNT_CHANGED')),
  old_amount numeric(14,2),
  new_amount numeric(14,2),
  effective_on date not null,
  reason text check (reason is null or length(reason) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint cse_service_same_org foreign key (client_service_id, organization_id) references public.client_services (id, organization_id),
  constraint cse_client_same_org foreign key (client_id, organization_id) references public.clients (id, organization_id)
);
create index cse_service_idx on public.client_service_events (client_service_id, created_at desc);
alter table public.client_service_events enable row level security;
revoke all on public.client_service_events from anon, authenticated;
grant select, insert on public.client_service_events to authenticated;
grant all on public.client_service_events to service_role;
create policy cse_select_own_org on public.client_service_events for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy cse_insert_own_org on public.client_service_events for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());

create or replace function public.end_client_service(p_service_id uuid, p_effective date, p_reason text default null)
returns public.client_services language plpgsql security invoker set search_path = public as $$
declare s public.client_services;
begin
  select * into s from public.client_services where id = p_service_id for update;
  if s.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if s.ends_at is not null and s.ends_at <= p_effective then raise exception 'QARVON_ALREADY_ENDED'; end if;
  if s.starts_at is not null and p_effective < s.starts_at then raise exception 'QARVON_INVALID_DATE'; end if;
  update public.client_services
     set ends_at = p_effective, active = (p_effective > current_date)
   where id = s.id returning * into s;
  insert into public.client_service_events (organization_id, client_id, client_service_id, action, old_amount, effective_on, reason)
    values (s.organization_id, s.client_id, s.id, 'ENDED', s.amount, p_effective, p_reason);
  return s;
end $$;

create or replace function public.change_client_service_amount(p_service_id uuid, p_new_amount numeric, p_effective date, p_reason text default null)
returns public.client_services language plpgsql security invoker set search_path = public as $$
declare old public.client_services; fresh public.client_services;
begin
  if p_new_amount is null or p_new_amount < 0 then raise exception 'QARVON_INVALID_AMOUNT'; end if;
  select * into old from public.client_services where id = p_service_id for update;
  if old.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if old.ends_at is not null and old.ends_at < p_effective then raise exception 'QARVON_ALREADY_ENDED'; end if;
  if old.starts_at is not null and p_effective <= old.starts_at then raise exception 'QARVON_INVALID_DATE'; end if;
  if old.amount = p_new_amount then raise exception 'QARVON_NO_CHANGE'; end if;

  update public.client_services set ends_at = p_effective - 1, active = ((p_effective - 1) >= current_date) where id = old.id;
  insert into public.client_services (organization_id, client_id, service_type_id, contracting_model, billing_type, amount, recurrence, due_day, starts_at, ends_at, active)
    values (old.organization_id, old.client_id, old.service_type_id, old.contracting_model, old.billing_type, p_new_amount, old.recurrence, old.due_day, p_effective, old.ends_at, true)
    returning * into fresh;
  insert into public.client_service_events (organization_id, client_id, client_service_id, related_service_id, action, old_amount, new_amount, effective_on, reason)
    values (old.organization_id, old.client_id, old.id, fresh.id, 'AMOUNT_CHANGED', old.amount, p_new_amount, p_effective, p_reason);
  return fresh;
end $$;

revoke all on function public.end_client_service(uuid, date, text), public.change_client_service_amount(uuid, numeric, date, text) from public, anon;
grant execute on function public.end_client_service(uuid, date, text), public.change_client_service_amount(uuid, numeric, date, text) to authenticated;
-- Pós-validação: select proname from pg_proc where proname in ('end_client_service','change_client_service_amount');
