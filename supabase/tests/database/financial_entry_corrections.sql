-- A1: correção auditada. Executar após aplicar 20261219100000.
begin;
select plan(11);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', 's@example.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@example.com', 'SALES'),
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
  '{"description":"Avulsa","amount":"100","category_id":"00000000-0000-0000-0000-00000000cc01","competence_date":"2026-01-10","due_date":"2026-01-10","request_id":"11111111-1111-4111-8111-111111111111"}',
  '00000000-0000-0000-0000-00000000ac01', '2026-01-10') as id;

select throws_ok($$ select public.update_financial_entry('REVENUE', (select id from ids), '{"description":"X"}', '') $$, 'QARVON_INVALID_INPUT', 'motivo obrigatório');
select public.update_financial_entry('REVENUE', (select id from ids), '{"description":"Corrigida","amount":150}', 'valor errado');
select is((select status::text from public.receivables), 'PARTIALLY_PAID', 'valor maior que o pago reabre o saldo');
select is((select count(*)::int from public.financial_entry_audit where action = 'UPDATED'), 1, 'edição auditada');
select throws_ok($$ select public.update_financial_entry('REVENUE', (select id from ids), '{"amount":50}', 'reduzir') $$, 'QARVON_HAS_PAYMENTS', 'não reduz abaixo do pago');

select public.correct_entry_payment('REVENUE', (select id from public.receivable_payments), '00000000-0000-0000-0000-00000000ac02', '2026-01-11', 'conta errada');
select is((select count(*)::int from public.receivable_payments where reversed_at is null and financial_account_id = '00000000-0000-0000-0000-00000000ac02'), 1, 'novo pagamento na conta correta');
select is((select count(*)::int from public.receivable_payments where reversed_at is not null), 1, 'original preservado como estornado');
select throws_ok($$ select public.remove_financial_entry('REVENUE', (select id from ids), 'DELETE', 'excluir') $$, 'QARVON_HAS_PAYMENTS', 'com histórico de pagamento não exclui');

select public.remove_financial_entry('EXPENSE', public.create_financial_entry('EXPENSE',
  '{"description":"Dup","amount":"10","category_id":"00000000-0000-0000-0000-00000000cc02","competence_date":"2026-01-10","due_date":"2026-01-10","request_id":"22222222-2222-4222-8222-222222222222"}'),
  'DELETE', 'duplicado');
select is((select count(*)::int from public.payables), 0, 'exclusão sem dependências');
select is((select count(*)::int from public.financial_entry_audit where action = 'DELETED'), 1, 'exclusão auditada');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.remove_financial_entry('REVENUE', (select id from ids), 'CANCEL', 'teste') $$, '42501', 'não-ADMIN bloqueado');
select * from finish();
rollback;
