-- Reverte 20261217100000. APAGA os LTVs históricos informados (exporte antes).
-- Recorrências já editadas permanecem como estão.
begin;
drop function if exists public.edit_recurrence(uuid, date, text, jsonb);
drop function if exists public.month_day(date, int);
alter table public.receivables drop constraint if exists receivables_single_origin;
drop trigger if exists reject_internal_client on public.recurring_expense_templates;
drop function if exists public.reject_internal_recurring_revenue();
drop table if exists public.client_ltv_records;
create or replace function public.guard_recurring_kind()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_kind text;
begin
  if tg_table_name = 'payables' then
    if new.recurring_expense_template_id is null then return new; end if;
    select kind into v_kind from public.recurring_expense_templates where id = new.recurring_expense_template_id;
    if v_kind = 'REVENUE' then return null; end if;
  else
    if new.recurring_template_id is null then return new; end if;
    select kind into v_kind from public.recurring_expense_templates where id = new.recurring_template_id;
    if v_kind <> 'REVENUE' then raise exception 'QARVON_RECURRING_KIND'; end if;
  end if;
  return new;
end $$;
commit;
