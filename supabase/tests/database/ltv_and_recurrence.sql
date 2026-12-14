-- Incremento C (20261217100000).
begin;
select plan(17);
insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'), ('00000000-0000-0000-0000-0000000000a3', 's@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'p@example.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@example.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@example.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@example.com', 'ADMIN');
insert into public.financial_accounts (id, organization_id, name, type) values
  ('00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-000000000001', 'Banco', 'BANK'),
  ('00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-000000000001', 'Caixa', 'CASH');
insert into public.financial_categories (id, organization_id, name, kind, dre_group) values
  ('00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-000000000001', 'Rec', 'REVENUE', 'GROSS_REVENUE'),
  ('00000000-0000-0000-0000-00000000cc02', '00000000-0000-0000-0000-000000000001', 'Desp', 'EXPENSE', 'OPERATING_EXPENSE');

insert into public.clients (id, organization_id, trade_name, status) values ('00000000-0000-0000-0000-00000000c1a1', '00000000-0000-0000-0000-000000000001', 'Cliente', 'ACTIVE');
insert into public.clients (id, organization_id, trade_name, status, is_internal) values ('00000000-0000-0000-0000-00000000c1a2', '00000000-0000-0000-0000-000000000001', 'Interna', 'ACTIVE', true);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

insert into public.client_ltv_records (organization_id, client_id, historical_amount, source) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c1a1', 5000, 'planilha 2026');
select is((select cutoff_date from public.client_ltv_records), '2027-01-01'::date, 'marco padrão');
select is((select count(*)::int from public.receivables) + (select count(*)::int from public.receivable_payments), 0, 'LTV histórico não gera título nem pagamento');
select throws_ok($$ insert into public.client_ltv_records (organization_id, client_id, historical_amount, source) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c1a2', 1, 'x') $$, 'QARVON_INTERNAL_CLIENT', 'conta interna fora do LTV');
select throws_ok($$ insert into public.recurring_expense_templates (organization_id, kind, client_id, amount, due_day, starts_at) values ('00000000-0000-0000-0000-000000000001', 'REVENUE', '00000000-0000-0000-0000-00000000c1a2', 1, 1, '2027-01-01') $$, 'QARVON_INTERNAL_CLIENT', 'sem receita recorrente interna');

insert into public.recurring_expense_templates (id, organization_id, kind, description, amount, due_day, starts_at)
  values ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-000000000001', 'REVENUE', 'Mensal', 100, 5, '2026-01-01');
insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-01-01', '2026-01-05', 100), ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-02-01', '2026-02-05', 100),
         ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-03-01', '2026-03-05', 100);
select public.register_receivable_payment((select id from public.receivables where competence_date = '2026-03-01'),
  '00000000-0000-0000-0000-00000000ac01', 40, '2026-03-05', null);

select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-02-10', 'ONE', '{"amount":"150"}');
select is((select amount from public.receivables where competence_date = '2026-02-01'), 150.00, 'só esta ocorrência');
select is((select amount from public.recurring_expense_templates where id = '00000000-0000-0000-0000-00000000dd01'), 100.00, 'modelo não muda');
select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-04-01', 'ONE', '{"skip":true}');
select is((select status::text from public.receivables where competence_date = '2026-04-01'), 'CANCELLED', 'pula ocorrência não gerada');

select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-02-01', 'FOLLOWING', '{"amount":"200"}');
select is((select ends_at from public.recurring_expense_templates where id = '00000000-0000-0000-0000-00000000dd01'), '2026-01-31'::date, 'modelo antigo encerrado');
select is((select amount from public.receivables where competence_date = '2026-01-01'), 100.00, 'passado preservado');
select is((select amount from public.receivables where competence_date = '2026-02-01'), 200.00, 'pendente atualizado');
select is((select amount from public.receivables where competence_date = '2026-03-01'), 100.00, 'parcialmente liquidado preservado');
select is((select count(distinct recurring_template_id)::int from public.receivables where competence_date >= '2026-02-01'), 1, 'gerados passam ao novo modelo');
insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-05-01', '2026-05-05', 100);
select is((select count(*)::int from public.receivables), 4, 'job com modelo antigo não duplica');
select throws_ok($$ select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-03-01', 'ONE', '{}') $$, 'QARVON_INVALID_INPUT', 'fora da vigência');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.client_ltv_records), 0, 'SALES não lê LTV');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-01-01', 'ONE', '{}') $$, '42501', 'PRODUCTION não edita');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.client_ltv_records), 0, 'outra organização não lê');
select * from finish();
rollback;
