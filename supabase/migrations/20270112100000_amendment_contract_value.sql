-- Aditivos passam a refletir no valor mensal do contrato (MRR por contrato RECORRENTE):
-- cada aditivo guarda a variação mensal (monthly_delta) e é APLICADO em contracts.monthly_value
-- na data de vigência (imediatamente se já vigente; senão por apply_due_contract_amendments(),
-- idempotente, chamada ao abrir o contrato/cockpit). Nenhum valor histórico é sobrescrito: a
-- variação fica registrada no aditivo. Depende de 20270107100000_contract_amendments.sql.
-- Pré-validação: select column_name from information_schema.columns where table_name='contract_amendments' and column_name='monthly_delta';  -- vazio
-- Recuperação: supabase/maintenance/rollback_20270112100000.sql
do $$ begin
  if to_regclass('public.contract_amendments') is null then raise exception 'Aplique antes 20270107100000_contract_amendments.sql'; end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='contract_amendments' and column_name='monthly_delta') then raise exception 'monthly_delta já existe.'; end if;
end $$;

alter table public.contract_amendments add column monthly_delta numeric(14,2) not null default 0, add column applied_at timestamptz;

create or replace function public.apply_one_amendment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.contract_amendments;
begin
  select * into a from public.contract_amendments where id = p_id and applied_at is null for update;
  if a.id is null then return; end if;
  if a.monthly_delta <> 0 then
    update public.contracts set monthly_value = greatest(coalesce(monthly_value, 0) + a.monthly_delta, 0)
     where id = a.contract_id and billing_type = 'RECURRING';
  end if;
  update public.contract_amendments set applied_at = now() where id = a.id;
end $$;
revoke all on function public.apply_one_amendment(uuid) from public, anon, authenticated;

create or replace function public.apply_due_contract_amendments()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; v_org uuid := public.current_profile_organization_id(); v_today date;
begin
  if v_org is null then return 0; end if;
  v_today := (now() at time zone coalesce((select o.timezone from public.organizations o where o.id = v_org), 'America/Sao_Paulo'))::date;
  for r in select id from public.contract_amendments
            where applied_at is null and effective_on <= v_today and organization_id = v_org order by effective_on, number loop
    perform public.apply_one_amendment(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- Job diário (service_role): aplica, por organização e no fuso dela, os aditivos vencidos.
-- Idempotente (applied_at). As leituras de MRR/projeção/geração também chamam a versão por
-- sessão antes de calcular, então não existe janela de valor desatualizado entre vigência e job.
create or replace function public.apply_due_contract_amendments_all()
returns table(organization_id uuid, applied integer) language plpgsql security definer set search_path = public as $$
declare o record; r record; n integer; v_today date;
begin
  for o in select id, timezone from public.organizations loop
    v_today := (now() at time zone coalesce(o.timezone, 'America/Sao_Paulo'))::date; n := 0;
    for r in select a.id from public.contract_amendments a
              where a.applied_at is null and a.effective_on <= v_today and a.organization_id = o.id order by a.effective_on, a.number loop
      perform public.apply_one_amendment(r.id); n := n + 1;
    end loop;
    organization_id := o.id; applied := n; return next;
  end loop;
end $$;
revoke all on function public.apply_due_contract_amendments_all() from public, anon, authenticated;
grant execute on function public.apply_due_contract_amendments_all() to service_role;

revoke all on function public.apply_due_contract_amendments() from public, anon;
grant execute on function public.apply_due_contract_amendments() to authenticated;

create or replace function public.register_contract_amendment(
  p_contract_id uuid, p_kind text, p_effective date, p_description text,
  p_client_service_id uuid default null, p_new_amount numeric default null, p_new_ends_at date default null)
returns public.contract_amendments language plpgsql security definer set search_path = public as $$
declare v_delta numeric := 0; c public.contracts; v_today date; s public.client_services; a public.contract_amendments; n integer; v_old jsonb; v_new jsonb; v_service uuid := p_client_service_id;
begin
  -- SECURITY DEFINER: a autorização é explícita (a tabela não aceita escrita direta).
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  select * into c from public.contracts where id = p_contract_id and organization_id = public.current_profile_organization_id() for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  v_today := (now() at time zone coalesce((select o.timezone from public.organizations o where o.id = c.organization_id), 'America/Sao_Paulo'))::date;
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
    if s.billing_type = 'RECURRING' then v_delta := p_new_amount - s.amount; end if;
  elsif p_kind = 'SERVICE_END' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('ends_at', s.ends_at);
    perform public.end_client_service(s.id, p_effective, 'Aditivo: ' || p_description);
    v_new := jsonb_build_object('ends_at', p_effective);
    if s.billing_type = 'RECURRING' then v_delta := -s.amount; end if;
  elsif p_kind = 'SERVICE_ADD' then
    if exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_ALREADY_IN_CONTRACT'; end if;
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, s.id);
    v_old := null; v_new := jsonb_build_object('client_service_id', s.id, 'amount', s.amount);
    if s.billing_type = 'RECURRING' then v_delta := s.amount; end if;
  elsif p_kind = 'TERM_EXTENSION' then
    if p_new_ends_at is null or (c.ends_at is not null and p_new_ends_at <= c.ends_at) then raise exception 'QARVON_INVALID_DATE'; end if;
    v_old := jsonb_build_object('ends_at', c.ends_at);
    update public.contracts set ends_at = p_new_ends_at where id = c.id;
    v_new := jsonb_build_object('ends_at', p_new_ends_at);
  else
    raise exception 'QARVON_INVALID_KIND';
  end if;

  select coalesce(max(number), 0) + 1 into n from public.contract_amendments where contract_id = c.id;
  insert into public.contract_amendments (organization_id, contract_id, number, kind, effective_on, client_service_id, old_value, new_value, description, monthly_delta)
    values (c.organization_id, c.id, n, p_kind, p_effective, p_client_service_id, v_old, v_new, p_description, v_delta)
    returning * into a;
  -- vigência já iniciada: aplica agora; futura: apply_due_contract_amendments() aplica no dia
  if p_effective <= v_today then
    perform public.apply_one_amendment(a.id);
    select * into a from public.contract_amendments where id = a.id;
  end if;
  return a;
end $$;
