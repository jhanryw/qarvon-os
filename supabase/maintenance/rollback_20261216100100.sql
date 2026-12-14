-- Reverte 20261216100100. Falha (sem alterar nada) se já houver lançamentos sem
-- cliente/fornecedor: exporte e trate esses registros antes. APAGA transferências.
-- O valor de enum NON_OPERATING permanece (PostgreSQL não remove valores).
begin;
drop function if exists public.create_financial_entry(text, jsonb, uuid, date);
drop trigger if exists guard_recurring_kind on public.payables;
drop trigger if exists guard_recurring_kind on public.receivables;
drop trigger if exists guard_payment_date on public.payable_payments;
drop trigger if exists guard_payment_date on public.receivable_payments;
drop trigger if exists guard_financial_title on public.payables;
drop trigger if exists guard_financial_title on public.receivables;
drop function if exists public.guard_recurring_kind(), public.guard_payment_date(), public.guard_financial_title();
drop table if exists public.financial_transfers;
alter table public.receivables alter column client_id set not null;
alter table public.payables alter column supplier_name set not null;
update public.recurring_expense_templates set active = false where kind = 'REVENUE';
alter table public.recurring_expense_templates alter column supplier_name set not null;
alter table public.receivables drop column counterparty, drop column payment_method, drop column notes,
  drop column scheduled_for, drop column recurring_template_id, drop column request_id;
alter table public.payables drop column payment_method, drop column notes, drop column scheduled_for, drop column request_id;
alter table public.recurring_expense_templates drop column kind, drop column description, drop column client_id;
alter table public.financial_accounts drop column opening_balance, drop column opening_date;
commit;
