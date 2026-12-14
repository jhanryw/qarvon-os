-- Conclusão do financeiro: série de recorrência, lotes de importação, CAC e checklist.
do $$ begin
  if to_regclass('public.client_ltv_records') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261217100000_client_ltv_and_recurrence_edit.sql';
  end if;
end $$;

-- Série: liga os trechos criados por "esta e as próximas".
alter table public.recurring_expense_templates add column series_id uuid not null default gen_random_uuid();
create index recurring_templates_series_idx on public.recurring_expense_templates (organization_id, series_id);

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
      cost_center_id, description, amount, due_day, starts_at, ends_at, active, series_id)
    values (v_org, t.kind, t.supplier_name, t.client_id, v_category, t.cost_center_id, v_description, v_amount,
      v_day, v_month, v_ends, t.active, t.series_id)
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

-- Interrompe a série inteira e cancela só títulos de meses futuros sem liquidação.
create or replace function public.interrupt_recurrence_series(p_template_id uuid)
returns int language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_series uuid; v_next date; v_count int := 0; v_n int;
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  select series_id into v_series from public.recurring_expense_templates where id = p_template_id and organization_id = v_org;
  if v_series is null then raise exception 'QARVON_INVALID_INPUT'; end if;
  select (date_trunc('month', now() at time zone timezone) + interval '1 month')::date into v_next
    from public.organizations where id = v_org;
  update public.recurring_expense_templates set active = false where organization_id = v_org and series_id = v_series;
  update public.receivables r set status = 'CANCELLED'
    from public.recurring_expense_templates t
    where t.series_id = v_series and t.organization_id = v_org and r.recurring_template_id = t.id
      and r.competence_date >= v_next and r.status = 'PENDING';
  get diagnostics v_n = row_count; v_count := v_count + v_n;
  update public.payables p set status = 'CANCELLED'
    from public.recurring_expense_templates t
    where t.series_id = v_series and t.organization_id = v_org and p.recurring_expense_template_id = t.id
      and p.competence_date >= v_next and p.status = 'PENDING';
  get diagnostics v_n = row_count; v_count := v_count + v_n;
  return v_count;
end $$;
revoke all on function public.interrupt_recurrence_series(uuid) from public, anon;
grant execute on function public.interrupt_recurrence_series(uuid) to authenticated;

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  kind text not null check (kind in ('ENTRIES','OLD_TITLES','LTV','OPENING_BALANCES')),
  file_name text not null,
  file_hash text not null,
  row_count int not null,
  status text not null default 'APPLIED' check (status in ('APPLIED','REVERTED')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  reverted_at timestamptz,
  unique (id, organization_id)
);
-- o mesmo arquivo não é aplicado duas vezes
create unique index import_batches_file_key on public.import_batches (organization_id, kind, file_hash) where status = 'APPLIED';

create table public.import_batch_items (
  batch_id uuid not null,
  organization_id uuid not null,
  row_number int not null,
  entity text not null,
  entity_id uuid not null,
  previous jsonb,
  applied jsonb,
  outcome text,
  primary key (batch_id, row_number),
  foreign key (batch_id, organization_id) references public.import_batches (id, organization_id)
);

alter table public.client_ltv_records
  add column acquisition_cost numeric(14, 2) check (acquisition_cost >= 0),
  add column reverted_at timestamptz;

create table public.finance_checklist_confirmations (
  organization_id uuid not null references public.organizations (id),
  item text not null check (item in ('CONTRACTS','CATEGORIES','OLD_RECEIVABLES','OLD_PAYABLES',
    'RECURRING_REVENUE','RECURRING_EXPENSE')),
  confirmed_by uuid default auth.uid(),
  confirmed_at timestamptz not null default now(),
  primary key (organization_id, item)
);

do $$
declare t text;
begin
  foreach t in array array['import_batches','import_batch_items','finance_checklist_confirmations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated
      using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = ''ADMIN'')
      with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = ''ADMIN'')',
      t || '_admin', t);
  end loop;
end $$;
grant update (status, reverted_at) on public.import_batches to authenticated;
grant update (outcome) on public.import_batch_items to authenticated;
grant update (reverted_at) on public.client_ltv_records to authenticated;
grant delete on public.finance_checklist_confirmations to authenticated;

-- Importação atômica: ou o lote inteiro entra, ou nada. Usa as mesmas rotinas
-- do lançamento manual (create_financial_entry e liquidação).
create or replace function public.import_financial_batch(
  p_kind text, p_file_name text, p_file_hash text, p_rows jsonb
) returns uuid language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_batch uuid; v_row jsonb; v_entry jsonb; v_n int; v_id uuid; v_dup boolean;
  v_account public.financial_accounts; v_previous date;
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  insert into public.import_batches (organization_id, kind, file_name, file_hash, row_count)
    values (v_org, p_kind, p_file_name, p_file_hash, jsonb_array_length(p_rows))
    returning id into v_batch;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_n := (v_row->>'row')::int;
    if p_kind in ('ENTRIES', 'OLD_TITLES') then
      v_entry := v_row->'entry';
      if p_kind = 'OLD_TITLES' and ((v_entry->>'competence_date')::date >= '2027-01-01' or v_row->>'paid_at' is not null) then
        raise exception 'QARVON_INVALID_INPUT';
      end if;
      if v_row->>'type' = 'REVENUE' then
        select exists (select 1 from public.receivables where organization_id = v_org and status <> 'CANCELLED'
          and amount = (v_entry->>'amount')::numeric and due_date = (v_entry->>'due_date')::date
          and lower(btrim(description)) = lower(btrim(v_entry->>'description'))) into v_dup;
      else
        select exists (select 1 from public.payables where organization_id = v_org and status <> 'CANCELLED'
          and amount = (v_entry->>'amount')::numeric and due_date = (v_entry->>'due_date')::date
          and lower(btrim(description)) = lower(btrim(v_entry->>'description'))) into v_dup;
      end if;
      if v_dup and not coalesce((v_row->>'allow_duplicate')::boolean, false) then
        raise exception 'QARVON_DUPLICATE_ROW %', v_n;
      end if;
      v_id := public.create_financial_entry(v_row->>'type',
        v_entry || jsonb_build_object('request_id', gen_random_uuid()),
        (v_row->>'account_id')::uuid, (v_row->>'paid_at')::date);
      insert into public.import_batch_items (batch_id, organization_id, row_number, entity, entity_id)
        values (v_batch, v_org, v_n, v_row->>'type', v_id);
    elsif p_kind = 'LTV' then
      select relationship_started_at into v_previous from public.clients
        where id = (v_row->>'client_id')::uuid and organization_id = v_org for update;
      if not found then raise exception 'QARVON_INVALID_INPUT'; end if;
      insert into public.client_ltv_records (organization_id, client_id, historical_amount, cutoff_date, source, notes, acquisition_cost)
        values (v_org, (v_row->>'client_id')::uuid, (v_row->>'amount')::numeric, (v_row->>'cutoff_date')::date,
          v_row->>'source', v_row->>'notes', (v_row->>'acquisition_cost')::numeric)
        returning id into v_id;
      if v_row->>'relationship_started_at' is not null then
        update public.clients set relationship_started_at = (v_row->>'relationship_started_at')::date
          where id = (v_row->>'client_id')::uuid and organization_id = v_org;
      end if;
      insert into public.import_batch_items (batch_id, organization_id, row_number, entity, entity_id, previous, applied)
        values (v_batch, v_org, v_n, 'LTV', v_id,
          jsonb_build_object('client_id', v_row->>'client_id', 'relationship_started_at', v_previous),
          jsonb_build_object('relationship_started_at', v_row->>'relationship_started_at'));
    else
      select * into v_account from public.financial_accounts
        where id = (v_row->>'account_id')::uuid and organization_id = v_org for update;
      if v_account.id is null then raise exception 'QARVON_INVALID_INPUT'; end if;
      if exists (select 1 from public.import_batch_items where batch_id = v_batch and entity_id = v_account.id) then
        raise exception 'QARVON_DUPLICATE_ROW %', v_n;
      end if;
      update public.financial_accounts set opening_balance = (v_row->>'balance')::numeric,
        opening_date = (v_row->>'date')::date where id = v_account.id;
      insert into public.import_batch_items (batch_id, organization_id, row_number, entity, entity_id, previous, applied)
        values (v_batch, v_org, v_n, 'OPENING', v_account.id,
          jsonb_build_object('balance', v_account.opening_balance, 'date', v_account.opening_date),
          jsonb_build_object('balance', (v_row->>'balance')::numeric, 'date', v_row->>'date'));
    end if;
  end loop;
  return v_batch;
end $$;

-- Reversão: cancela (nunca apaga) o que não foi liquidado nem alterado depois.
create or replace function public.revert_import_batch(p_batch_id uuid)
returns jsonb language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  b public.import_batches; i record; v_outcome text; v_done int := 0; v_kept int := 0; v_title record;
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  select * into b from public.import_batches where id = p_batch_id and organization_id = v_org for update;
  if b.id is null or b.status <> 'APPLIED' then raise exception 'QARVON_INVALID_INPUT'; end if;

  for i in select * from public.import_batch_items where batch_id = b.id order by row_number loop
    v_outcome := 'REVERTED';
    if i.entity in ('REVENUE', 'EXPENSE') then
      if i.entity = 'REVENUE' then
        select status, updated_at, exists (select 1 from public.receivable_payments where receivable_id = r.id and reversed_at is null) as paid
          into v_title from public.receivables r where r.id = i.entity_id for update;
      else
        select status, updated_at, exists (select 1 from public.payable_payments where payable_id = p.id and reversed_at is null) as paid
          into v_title from public.payables p where p.id = i.entity_id for update;
      end if;
      if v_title.paid then v_outcome := 'KEPT_SETTLED';
      elsif v_title.updated_at > b.created_at then v_outcome := 'KEPT_CHANGED';
      elsif i.entity = 'REVENUE' then update public.receivables set status = 'CANCELLED' where id = i.entity_id;
      else update public.payables set status = 'CANCELLED' where id = i.entity_id;
      end if;
    elsif i.entity = 'LTV' then
      if exists (select 1 from public.client_ltv_records n, public.client_ltv_records o
          where o.id = i.entity_id and n.client_id = o.client_id and n.reverted_at is null and n.created_at > o.created_at) then
        v_outcome := 'KEPT_CHANGED';
      else
        update public.client_ltv_records set reverted_at = now() where id = i.entity_id;
        if i.applied->>'relationship_started_at' is not null then
          update public.clients set relationship_started_at = (i.previous->>'relationship_started_at')::date
            where id = (i.previous->>'client_id')::uuid and organization_id = v_org
              and relationship_started_at = (i.applied->>'relationship_started_at')::date;
        end if;
      end if;
    else
      update public.financial_accounts set opening_balance = (i.previous->>'balance')::numeric,
          opening_date = (i.previous->>'date')::date
        where id = i.entity_id and opening_balance = (i.applied->>'balance')::numeric
          and opening_date = (i.applied->>'date')::date
          and not exists (select 1 from public.receivable_payments where financial_account_id = i.entity_id and created_at > b.created_at)
          and not exists (select 1 from public.payable_payments where financial_account_id = i.entity_id and created_at > b.created_at)
          and not exists (select 1 from public.financial_transfers
            where (from_account_id = i.entity_id or to_account_id = i.entity_id) and created_at > b.created_at);
      if not found then v_outcome := 'KEPT_CHANGED'; end if;
    end if;
    update public.import_batch_items set outcome = v_outcome where batch_id = b.id and row_number = i.row_number;
    if v_outcome = 'REVERTED' then v_done := v_done + 1; else v_kept := v_kept + 1; end if;
  end loop;
  update public.import_batches set status = 'REVERTED', reverted_at = now() where id = b.id;
  return jsonb_build_object('reverted', v_done, 'kept', v_kept);
end $$;
revoke all on function public.import_financial_batch(text, text, text, jsonb) from public, anon;
revoke all on function public.revert_import_batch(uuid) from public, anon;
grant execute on function public.import_financial_batch(text, text, text, jsonb) to authenticated;
grant execute on function public.revert_import_batch(uuid) to authenticated;
