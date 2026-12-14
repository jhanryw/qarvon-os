-- Reverte 20261218100000. APAGA o histórico de lotes, o CAC e as confirmações do
-- checklist (exporte antes). Lançamentos importados permanecem.
begin;
drop function if exists public.revert_import_batch(uuid);
drop function if exists public.import_financial_batch(text, text, text, jsonb);
drop function if exists public.interrupt_recurrence_series(uuid);
drop table if exists public.finance_checklist_confirmations, public.import_batch_items, public.import_batches;
-- registros de LTV revertidos não podem voltar a valer
delete from public.client_ltv_records where reverted_at is not null;
alter table public.client_ltv_records drop column acquisition_cost, drop column reverted_at;
revoke update on public.client_ltv_records from authenticated;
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
alter table public.recurring_expense_templates drop column series_id;
commit;
