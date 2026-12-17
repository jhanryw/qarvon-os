-- Aditivos de contrato: toda alteração de um contrato ATIVO (valor de serviço, encerramento
-- de serviço, inclusão de serviço, prorrogação) passa a ser um registro numerado e imutável;
-- os valores originais continuam no histórico (client_service_events, linhas de vigência).
-- Não gera nem cancela cobranças (receivables) já existentes: o financeiro usa a nova vigência
-- nas próximas gerações. Depende de 20270106100000_client_service_changes.sql.
-- Pré-validação: select to_regclass('public.contract_amendments');  -- nulo; e as funções end_client_service/change_client_service_amount devem existir.
-- Recuperação: supabase/maintenance/rollback_20270107100000.sql
do $$ begin
  if to_regclass('public.contract_amendments') is not null then raise exception 'contract_amendments já existe.'; end if;
  if to_regprocedure('public.change_client_service_amount(uuid,numeric,date,text)') is null then
    raise exception 'Aplique antes 20270106100000_client_service_changes.sql';
  end if;
end $$;

create table public.contract_amendments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  number integer not null check (number > 0),
  kind text not null check (kind in ('AMOUNT_CHANGE','SERVICE_END','SERVICE_ADD','TERM_EXTENSION')),
  effective_on date not null,
  client_service_id uuid,
  old_value jsonb,
  new_value jsonb,
  description text not null check (length(trim(description)) > 0 and length(description) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint contract_amendments_number_key unique (contract_id, number),
  constraint ca_contract_same_org foreign key (contract_id, organization_id) references public.contracts (id, organization_id)
);
alter table public.contract_amendments enable row level security;
revoke all on public.contract_amendments from anon, authenticated;
grant select on public.contract_amendments to authenticated;   -- escrita só pela função abaixo
grant all on public.contract_amendments to service_role;
create policy ca_select_own_org on public.contract_amendments for select to authenticated
  using (organization_id = public.current_profile_organization_id());

create or replace function public.register_contract_amendment(
  p_contract_id uuid, p_kind text, p_effective date, p_description text,
  p_client_service_id uuid default null, p_new_amount numeric default null, p_new_ends_at date default null)
returns public.contract_amendments language plpgsql security definer set search_path = public as $$
declare c public.contracts; s public.client_services; a public.contract_amendments; n integer; v_old jsonb; v_new jsonb; v_service uuid := p_client_service_id;
begin
  -- SECURITY DEFINER: a autorização é explícita (a tabela não aceita escrita direta).
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  select * into c from public.contracts where id = p_contract_id and organization_id = public.current_profile_organization_id() for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if c.status <> 'ACTIVE' then raise exception 'QARVON_CONTRACT_NOT_ACTIVE'; end if;

  if p_kind in ('AMOUNT_CHANGE','SERVICE_END','SERVICE_ADD') then
    if v_service is null then raise exception 'QARVON_SERVICE_REQUIRED'; end if;
    select * into s from public.client_services where id = v_service and organization_id = c.organization_id;
    if s.id is null or s.client_id <> c.client_id then raise exception 'QARVON_NOT_FOUND'; end if;
  end if;

  if p_kind = 'AMOUNT_CHANGE' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('amount', s.amount);
    -- cria nova linha de vigência; o aditivo passa a apontar para ela
    select id into v_service from public.change_client_service_amount(s.id, p_new_amount, p_effective, 'Aditivo: ' || p_description);
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, v_service);
    v_new := jsonb_build_object('amount', p_new_amount, 'client_service_id', v_service);
  elsif p_kind = 'SERVICE_END' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('ends_at', s.ends_at);
    perform public.end_client_service(s.id, p_effective, 'Aditivo: ' || p_description);
    v_new := jsonb_build_object('ends_at', p_effective);
  elsif p_kind = 'SERVICE_ADD' then
    if exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_ALREADY_IN_CONTRACT'; end if;
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, s.id);
    v_old := null; v_new := jsonb_build_object('client_service_id', s.id, 'amount', s.amount);
  elsif p_kind = 'TERM_EXTENSION' then
    if p_new_ends_at is null or (c.ends_at is not null and p_new_ends_at <= c.ends_at) then raise exception 'QARVON_INVALID_DATE'; end if;
    v_old := jsonb_build_object('ends_at', c.ends_at);
    update public.contracts set ends_at = p_new_ends_at where id = c.id;
    v_new := jsonb_build_object('ends_at', p_new_ends_at);
  else
    raise exception 'QARVON_INVALID_KIND';
  end if;

  select coalesce(max(number), 0) + 1 into n from public.contract_amendments where contract_id = c.id;
  insert into public.contract_amendments (organization_id, contract_id, number, kind, effective_on, client_service_id, old_value, new_value, description)
    values (c.organization_id, c.id, n, p_kind, p_effective, p_client_service_id, v_old, v_new, p_description)
    returning * into a;
  return a;
end $$;
revoke all on function public.register_contract_amendment(uuid, text, date, text, uuid, numeric, date) from public, anon;
grant execute on function public.register_contract_amendment(uuid, text, date, text, uuid, numeric, date) to authenticated;
-- Pós-validação: select proname from pg_proc where proname='register_contract_amendment';
