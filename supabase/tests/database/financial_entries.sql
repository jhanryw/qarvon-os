-- Incrementos A/B (20261216100000/100100).
begin;
select plan(20);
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

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table ids as select public.create_financial_entry('REVENUE',
  '{"description":"Avulsa","amount":"100","competence_date":"2026-01-10","due_date":"2026-01-10","request_id":"11111111-1111-4111-8111-111111111111"}',
  '00000000-0000-0000-0000-00000000ac01', '2026-01-10') as id;
select is((select status::text from public.receivables where id = (select id from ids)), 'PAID', 'receita sem cliente já liquidada');
select is((select count(*)::int from public.receivable_payments), 1, 'um pagamento');
select public.create_financial_entry('REVENUE',
  '{"description":"Avulsa","amount":"100","competence_date":"2026-01-10","due_date":"2026-01-10","request_id":"11111111-1111-4111-8111-111111111111"}',
  '00000000-0000-0000-0000-00000000ac01', '2026-01-10');
select is((select count(*)::int from public.receivables), 1, 'reenvio não duplica');
select throws_ok($$ select public.create_financial_entry('EXPENSE',
  '{"description":"Futuro","amount":"10","competence_date":"2026-01-10","due_date":"2026-01-10"}',
  '00000000-0000-0000-0000-00000000ac01', '2999-01-01') $$, 'QARVON_FUTURE_PAYMENT', 'data futura não liquida');
select is((select count(*)::int from public.payables), 0, 'falha na liquidação não deixa lançamento');
select public.create_financial_entry('EXPENSE',
  '{"description":"Agendada","amount":"50","competence_date":"2026-01-10","due_date":"2026-01-10","scheduled_for":"2026-01-11"}');
select is((select status::text from public.payables), 'PENDING', 'agendada continua pendente');
select throws_ok($$ update public.payables set category_id = '00000000-0000-0000-0000-00000000cc01' $$,
  'QARVON_CATEGORY_KIND', 'categoria de receita não entra em despesa');
select throws_ok($$ update public.receivables set status = 'CANCELLED' $$, 'QARVON_HAS_PAYMENTS', 'liquidado não é cancelado');
select throws_ok($$ update public.receivables set amount = 1 $$, 'QARVON_HAS_PAYMENTS', 'valor não fica abaixo do pago');

-- recorrência
insert into public.recurring_expense_templates (id, organization_id, kind, description, amount, due_day, starts_at)
  values ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-000000000001', 'REVENUE', 'Mensal', 10, 5, '2026-01-01');
insert into public.payables (organization_id, recurring_expense_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'x', '2026-02-01', '2026-02-05', 10);
select is((select count(*)::int from public.payables), 1, 'modelo de receita não vira conta a pagar');
insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-02-01', '2026-02-05', 10);
select throws_ok($$ insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-02-01', '2026-02-05', 10) $$,
  '23505', 'mesma competência não se repete');

insert into public.financial_transfers (organization_id, from_account_id, to_account_id, amount, transferred_at)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-00000000ac02', 5, '2026-01-02');
select is((select count(*)::int from public.financial_transfers), 1, 'ADMIN transfere');
select throws_ok($$ update public.financial_accounts set opening_balance = 1 $$, '23514', 'saldo de abertura exige data');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.create_financial_entry('REVENUE', '{"description":"x","amount":"1","competence_date":"2026-01-01","due_date":"2026-01-01"}') $$,
  '42501', 'SALES não lança');
select is((select count(*)::int from public.financial_transfers), 0, 'SALES não lê transferências');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ insert into public.financial_transfers (organization_id, from_account_id, to_account_id, amount, transferred_at)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-00000000ac02', 5, '2026-01-02') $$,
  '42501', 'PRODUCTION não transfere');
select is((select count(*)::int from public.receivables), 0, 'PRODUCTION não lê recebíveis');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.receivables), 0, 'outra organização não lê');
select is((select count(*)::int from public.financial_transfers), 0, 'nem transferências');
select throws_ok($$ select public.create_financial_entry('REVENUE', '{"description":"x","amount":"1","competence_date":"2026-01-01","due_date":"2026-01-01"}',
  '00000000-0000-0000-0000-00000000ac01', '2026-01-01') $$, 'QARVON_ACCOUNT_INACTIVE', 'não liquida em conta de outra organização');
select * from finish();
rollback;
