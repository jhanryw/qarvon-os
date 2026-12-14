-- Incremento C: LTV histórico informado, edição de recorrências.
do $$ begin
  if to_regclass('public.financial_transfers') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261216100100_financial_entries.sql';
  end if;
end $$;

-- LTV histórico: só registro gerencial (nunca vira título, pagamento ou caixa).
-- Só inclusão: o registro mais recente vale e os anteriores ficam para auditoria.
create table public.client_ltv_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  historical_amount numeric(14, 2) not null check (historical_amount >= 0),
  cutoff_date date not null default '2027-01-01',
  source text not null check (length(btrim(source)) > 0),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  constraint client_ltv_client_same_organization
    foreign key (client_id, organization_id) references public.clients (id, organization_id)
);
create index client_ltv_records_client_idx on public.client_ltv_records (organization_id, client_id, created_at desc);
alter table public.client_ltv_records enable row level security;
revoke all on public.client_ltv_records from anon, authenticated;
grant select, insert on public.client_ltv_records to authenticated;
create policy client_ltv_admin on public.client_ltv_records for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create trigger reject_internal_client before insert on public.client_ltv_records
  for each row execute function public.reject_internal_client();

-- Receita recorrente de conta interna travaria a geração mensal da organização.
create or replace function public.reject_internal_recurring_revenue()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.kind = 'REVENUE' and exists (select 1 from public.clients where id = new.client_id and is_internal) then
    raise exception 'QARVON_INTERNAL_CLIENT';
  end if;
  return new;
end $$;
create trigger reject_internal_client before insert or update of client_id, kind on public.recurring_expense_templates
  for each row execute function public.reject_internal_recurring_revenue();

-- um título tem uma única origem: nunca conta como contrato e recorrência
alter table public.receivables add constraint receivables_single_origin
  check (contract_id is null or recurring_template_id is null);

-- Além do tipo, barra competência fora da vigência do modelo (inclusive de um
-- job que tenha lido o modelo antes de uma edição).
create or replace function public.guard_recurring_kind()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_id uuid; t public.recurring_expense_templates;
begin
  if tg_table_name = 'payables' then v_id := new.recurring_expense_template_id;
  else v_id := new.recurring_template_id; end if;
  if v_id is null then return new; end if;
  select * into t from public.recurring_expense_templates where id = v_id;
  if tg_table_name = 'payables' and t.kind = 'REVENUE' then return null; end if;
  if tg_table_name = 'receivables' and t.kind <> 'REVENUE' then raise exception 'QARVON_RECURRING_KIND'; end if;
  if date_trunc('month', new.competence_date) < date_trunc('month', t.starts_at)
     or (t.ends_at is not null and date_trunc('month', new.competence_date) > date_trunc('month', t.ends_at)) then
    return null;
  end if;
  return new;
end $$;

create or replace function public.month_day(p_month date, p_day int)
returns date language sql immutable set search_path = ''
as $$ select (p_month + (least(p_day,
  extract(day from (p_month + interval '1 month - 1 day'))::int) - 1) * interval '1 day')::date $$;

-- p_scope: 'ONE' (só a competência p_month) ou 'FOLLOWING' (ela e as próximas).
-- p_changes: amount, due_day, category_id, description, ends_at, skip (só ONE).
-- Títulos com liquidação (mesmo parcial) e cancelados nunca têm valores alterados.
create or replace function public.edit_recurrence(
  p_template_id uuid, p_month date, p_scope text, p_changes jsonb
) returns uuid language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_month date := date_trunc('month', p_month)::date;
  t public.recurring_expense_templates;
  v_target uuid;
  v_amount numeric(14, 2); v_day int; v_category uuid; v_description text; v_ends date;
  v_skip boolean := coalesce((p_changes->>'skip')::boolean, false);
  v_title record;
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  select * into t from public.recurring_expense_templates where id = p_template_id and organization_id = v_org for update;
  if t.id is null or p_scope not in ('ONE', 'FOLLOWING')
     or (t.ends_at is not null and v_month > date_trunc('month', t.ends_at))
     or v_month < date_trunc('month', t.starts_at) then
    raise exception 'QARVON_INVALID_INPUT';
  end if;

  v_amount := coalesce((p_changes->>'amount')::numeric, t.amount);
  v_day := coalesce((p_changes->>'due_day')::int, t.due_day);
  v_category := coalesce((p_changes->>'category_id')::uuid, t.category_id);
  v_description := coalesce(p_changes->>'description', t.description,
    case t.kind when 'REVENUE' then 'Receita recorrente' else 'Despesa recorrente' end);
  v_ends := case when p_changes ? 'ends_at' then (p_changes->>'ends_at')::date else t.ends_at end;
  if v_amount <= 0 or v_day not between 1 and 31 then raise exception 'QARVON_INVALID_INPUT'; end if;

  if p_scope = 'ONE' then
    if t.kind = 'REVENUE' then
      select id, status into v_title from public.receivables where recurring_template_id = t.id and competence_date = v_month;
    else
      select id, status into v_title from public.payables where recurring_expense_template_id = t.id and competence_date = v_month;
    end if;
    if v_title.id is not null and v_title.status <> 'PENDING' then raise exception 'QARVON_HAS_PAYMENTS'; end if;
    if t.kind = 'REVENUE' then
      if v_title.id is null then
        insert into public.receivables (organization_id, client_id, category_id, recurring_template_id, counterparty,
          description, competence_date, due_date, amount, status)
        values (v_org, t.client_id, v_category, t.id, t.supplier_name, v_description, v_month,
          public.month_day(v_month, v_day), v_amount, case when v_skip then 'CANCELLED' else 'PENDING' end::public.receivable_status);
      else
        update public.receivables set amount = v_amount, category_id = v_category, description = v_description,
          due_date = public.month_day(v_month, v_day),
          status = case when v_skip then 'CANCELLED'::public.receivable_status else status end
        where id = v_title.id;
      end if;
    else
      if v_title.id is null then
        insert into public.payables (organization_id, supplier_name, category_id, cost_center_id,
          recurring_expense_template_id, description, competence_date, due_date, amount, status)
        values (v_org, t.supplier_name, v_category, t.cost_center_id, t.id, v_description, v_month,
          public.month_day(v_month, v_day), v_amount, case when v_skip then 'CANCELLED' else 'PENDING' end::public.payable_status);
      else
        update public.payables set amount = v_amount, category_id = v_category, description = v_description,
          due_date = public.month_day(v_month, v_day),
          status = case when v_skip then 'CANCELLED'::public.payable_status else status end
        where id = v_title.id;
      end if;
    end if;
    return t.id;
  end if;

  if v_month = date_trunc('month', t.starts_at) then
    v_target := t.id;
    update public.recurring_expense_templates set amount = v_amount, due_day = v_day, category_id = v_category,
      description = v_description, ends_at = v_ends where id = t.id;
  else
    insert into public.recurring_expense_templates (organization_id, kind, supplier_name, client_id, category_id,
      cost_center_id, description, amount, due_day, starts_at, ends_at, active)
    values (v_org, t.kind, t.supplier_name, t.client_id, v_category, t.cost_center_id, v_description, v_amount,
      v_day, v_month, v_ends, t.active)
    returning id into v_target;
    update public.recurring_expense_templates set ends_at = v_month - 1 where id = t.id;
    -- os títulos já gerados passam ao novo modelo: não são gerados de novo
    update public.receivables set recurring_template_id = v_target
      where recurring_template_id = t.id and competence_date >= v_month;
    update public.payables set recurring_expense_template_id = v_target
      where recurring_expense_template_id = t.id and competence_date >= v_month;
  end if;

  update public.receivables set amount = v_amount, category_id = v_category, description = v_description,
    due_date = public.month_day(competence_date, v_day)
    where recurring_template_id = v_target and competence_date >= v_month and status = 'PENDING';
  update public.payables set amount = v_amount, category_id = v_category, description = v_description,
    due_date = public.month_day(competence_date, v_day)
    where recurring_expense_template_id = v_target and competence_date >= v_month and status = 'PENDING';
  return v_target;
end $$;
revoke all on function public.edit_recurrence(uuid, date, text, jsonb) from public, anon;
grant execute on function public.edit_recurrence(uuid, date, text, jsonb) to authenticated;
