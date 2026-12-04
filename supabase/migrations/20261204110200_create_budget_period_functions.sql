-- RPCs de controle de verba (docs/specs/03-meta-marketing.md §5). RPC em
-- vez de INSERT direto (diferente do padrão simples de
-- lib/clients/mutations.ts) porque criar um período envolve duas tabelas
-- (budget_periods + budget_period_accounts) e precisa impedir
-- sobreposição de período para a mesma conta de forma atômica — um
-- INSERT/SELECT separado do client teria uma janela de corrida entre a
-- checagem e a escrita (CLAUDE.md §9/§8: dinheiro exige correção, não a
-- query mais simples).

-- create_budget_period: cria o período e vincula as contas, rejeitando
-- sobreposição de datas para qualquer conta já vinculada a outro período
-- ACTIVE (docs/DECISIONS.md Etapa D continuação — item de sobreposição).
create or replace function public.create_budget_period(
  p_client_id uuid,
  p_ad_account_ids uuid[],
  p_starts_at date,
  p_ends_at date,
  p_planned_amount numeric
) returns public.budget_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_profile_active boolean;
  v_ad_account_id uuid;
  v_overlap_count integer;
  v_currency text;
  v_account_currency text;
  v_row public.budget_periods;
begin
  v_organization_id := public.current_profile_organization_id();
  select profiles.active into v_profile_active from public.profiles where id = auth.uid();
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_ends_at < p_starts_at then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_planned_amount <= 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_ad_account_ids is null or array_length(p_ad_account_ids, 1) is null then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  -- Cliente e todas as contas precisam pertencer à organização atual —
  -- nunca confiado do input (CLAUDE.md §4).
  if not exists (
    select 1 from public.clients where id = p_client_id and organization_id = v_organization_id
  ) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  foreach v_ad_account_id in array p_ad_account_ids loop
    select currency into v_account_currency
      from public.ad_accounts
      where id = v_ad_account_id and organization_id = v_organization_id and client_id = p_client_id;

    if v_account_currency is null then
      perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
    end if;

    -- Todas as contas do período precisam ter a MESMA moeda — nunca somar
    -- planned_amount/spend de contas em moedas diferentes como se fosse
    -- um único valor (auditoria, docs/DECISIONS.md).
    if v_currency is null then
      v_currency := v_account_currency;
    elsif v_currency <> v_account_currency then
      perform public.raise_qarvon_error('QARVON_BUDGET_PERIOD_MIXED_CURRENCY');
    end if;

    -- Sobreposição: qualquer período ACTIVE já vinculado a esta conta cujo
    -- intervalo [starts_at, ends_at] cruza o novo intervalo.
    select count(*) into v_overlap_count
      from public.budget_period_accounts bpa
      join public.budget_periods bp on bp.id = bpa.budget_period_id
      where bpa.ad_account_id = v_ad_account_id
        and bp.organization_id = v_organization_id
        and bp.status = 'ACTIVE'
        and bp.starts_at <= p_ends_at
        and bp.ends_at >= p_starts_at;

    if v_overlap_count > 0 then
      perform public.raise_qarvon_error('QARVON_BUDGET_PERIOD_OVERLAP');
    end if;
  end loop;

  insert into public.budget_periods (organization_id, client_id, starts_at, ends_at, currency, planned_amount)
  values (v_organization_id, p_client_id, p_starts_at, p_ends_at, v_currency, p_planned_amount)
  returning * into v_row;

  foreach v_ad_account_id in array p_ad_account_ids loop
    insert into public.budget_period_accounts (budget_period_id, organization_id, ad_account_id)
    values (v_row.id, v_organization_id, v_ad_account_id);
  end loop;

  return v_row;
end;
$$;

revoke execute on function public.create_budget_period(uuid, uuid[], date, date, numeric) from public;
revoke execute on function public.create_budget_period(uuid, uuid[], date, date, numeric) from anon;
revoke execute on function public.create_budget_period(uuid, uuid[], date, date, numeric) from service_role;
grant execute on function public.create_budget_period(uuid, uuid[], date, date, numeric) to authenticated;

-- Aporte extraordinário: incremento atômico (nunca ler o valor atual no
-- client e escrever de volta — corrida entre duas edições simultâneas
-- duplicaria/perderia aporte).
create or replace function public.add_budget_period_adjustment(
  p_budget_period_id uuid,
  p_amount numeric
) returns public.budget_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_profile_active boolean;
  v_row public.budget_periods;
begin
  v_organization_id := public.current_profile_organization_id();
  select profiles.active into v_profile_active from public.profiles where id = auth.uid();
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  update public.budget_periods
    set extra_adjustments = extra_adjustments + p_amount
    where id = p_budget_period_id and organization_id = v_organization_id
    returning * into v_row;

  if v_row is null then
    perform public.raise_qarvon_error('QARVON_BUDGET_PERIOD_NOT_FOUND');
  end if;

  return v_row;
end;
$$;

revoke execute on function public.add_budget_period_adjustment(uuid, numeric) from public;
revoke execute on function public.add_budget_period_adjustment(uuid, numeric) from anon;
revoke execute on function public.add_budget_period_adjustment(uuid, numeric) from service_role;
grant execute on function public.add_budget_period_adjustment(uuid, numeric) to authenticated;

create or replace function public.close_budget_period(p_budget_period_id uuid)
returns public.budget_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_profile_active boolean;
  v_row public.budget_periods;
begin
  v_organization_id := public.current_profile_organization_id();
  select profiles.active into v_profile_active from public.profiles where id = auth.uid();
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  update public.budget_periods
    set status = 'CLOSED'
    where id = p_budget_period_id and organization_id = v_organization_id
    returning * into v_row;

  if v_row is null then
    perform public.raise_qarvon_error('QARVON_BUDGET_PERIOD_NOT_FOUND');
  end if;

  return v_row;
end;
$$;

revoke execute on function public.close_budget_period(uuid) from public;
revoke execute on function public.close_budget_period(uuid) from anon;
revoke execute on function public.close_budget_period(uuid) from service_role;
grant execute on function public.close_budget_period(uuid) to authenticated;
