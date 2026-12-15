-- A1: cenários de validação (caixa/DRE/LTV, papéis, isolamento, importação).
begin;
select plan(27);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'p@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.financial_accounts (id, organization_id, name, type) values
  ('00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-000000000001', 'Banco', 'BANK'),
  ('00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-000000000001', 'Caixa', 'CASH');
insert into public.financial_categories (id, organization_id, name, kind, dre_group) values
  ('00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-000000000001', 'Rec', 'REVENUE', 'GROSS_REVENUE'),
  ('00000000-0000-0000-0000-00000000cc02', '00000000-0000-0000-0000-000000000001', 'Desp', 'EXPENSE', 'OPERATING_EXPENSE');
insert into public.clients (id, organization_id, trade_name) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'Cli');
insert into public.recurring_expense_templates (id, organization_id, kind, description, amount, due_day, starts_at)
  values ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-000000000001', 'REVENUE', 'Mensal', 10, 5, '2026-01-01');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- lançamento antigo parcial (via liquidação direta)
create temp table r as select public.create_financial_entry('REVENUE',
  '{"description":"Antigo","amount":"1000","client_id":"00000000-0000-0000-0000-0000000000c1","category_id":"00000000-0000-0000-0000-00000000cc01","competence_date":"2025-03-10","due_date":"2025-03-10","request_id":"11111111-1111-4111-8111-111111111111"}') as id;
select public.register_receivable_payment((select id from r), '00000000-0000-0000-0000-00000000ac01', 400, '2025-03-12', null);
select is((select status::text from public.receivables where id = (select id from r)), 'PARTIALLY_PAID', 'antigo parcial');

-- valor: aumenta, reduz até o pago, abaixo do pago falha
select public.update_financial_entry('REVENUE', (select id from r), '{"amount":1200}', 'reajuste');
select is((select amount from public.receivables where id = (select id from r)), 1200::numeric, 'valor alterado com pagamento parcial');
select public.update_financial_entry('REVENUE', (select id from r), '{"amount":400}', 'reduzir ao pago');
select is((select status::text from public.receivables where id = (select id from r)), 'PAID', 'valor igual ao pago liquida');
select public.update_financial_entry('REVENUE', (select id from r), '{"amount":1000}', 'volta');
select throws_ok($$ select public.update_financial_entry('REVENUE', (select id from r), '{"amount":300}', 'abaixo') $$, 'QARVON_HAS_PAYMENTS', 'abaixo do pago bloqueia');
select public.update_financial_entry('REVENUE', (select id from r), '{"description":"Antigo corrigido","due_date":"2025-04-10","notes":"n","competence_date":"2025-04-01"}', 'campos');
select is((select competence_date::text from public.receivables where id = (select id from r)), '2025-04-01', 'competência de lançamento antigo');

-- caixa/LTV antes e depois de corrigir conta e data
create temp table before as select
  (select coalesce(sum(amount),0) from public.receivable_payments where reversed_at is null) as total,
  (select coalesce(sum(amount),0) from public.receivable_payments where reversed_at is null and receivable_id = (select id from r)) as client_ltv;
select public.correct_entry_payment('REVENUE', (select id from public.receivable_payments where reversed_at is null), '00000000-0000-0000-0000-00000000ac02', '2025-03-15', 'conta e data');
select is((select coalesce(sum(amount),0) from public.receivable_payments where reversed_at is null), (select total from before), 'caixa total inalterado após correção');
select is((select coalesce(sum(amount),0) from public.receivable_payments where reversed_at is null and financial_account_id = '00000000-0000-0000-0000-00000000ac01'), 0::numeric, 'saiu da conta errada');
select is((select paid_at::text from public.receivable_payments where reversed_at is null), '2025-03-15', 'data corrigida');
select is((select status::text from public.receivables where id = (select id from r)), 'PARTIALLY_PAID', 'status preservado (DRE/LTV)');
select throws_ok($$ select public.correct_entry_payment('REVENUE', (select id from public.receivable_payments where reversed_at is null), '00000000-0000-0000-0000-00000000ac02', '2999-01-01', 'futuro') $$, 'QARVON_FUTURE_PAYMENT', 'data futura rejeitada');
select is((select count(*)::int from public.receivable_payments where reversed_at is null), 1, 'falha da correção não perde o pagamento (atômico)');

-- estorno e cancelamento
select public.reverse_entry_payment('REVENUE', (select id from public.receivable_payments where reversed_at is null), 'lançado por engano');
select is((select status::text from public.receivables where id = (select id from r)), 'PENDING', 'estorno recalcula status');
select is((select coalesce(sum(amount),0) from public.receivable_payments where reversed_at is null), 0::numeric, 'LTV realizado exclui estornado');
select throws_ok($$ select public.reverse_entry_payment('REVENUE', (select id from public.receivable_payments limit 1), 'dup') $$, 'QARVON_PAYMENT_ALREADY_REVERSED', 'estorno duplo bloqueado');
select throws_ok($$ select public.remove_financial_entry('REVENUE', (select id from r), 'DELETE', 'excluir') $$, 'QARVON_HAS_PAYMENTS', 'histórico de pagamento impede exclusão');
select public.remove_financial_entry('REVENUE', (select id from r), 'CANCEL', 'cancelar');
select is((select status::text from public.receivables where id = (select id from r)), 'CANCELLED', 'cancelado');
select throws_ok($$ select public.update_financial_entry('REVENUE', (select id from r), '{"description":"x"}', 'edit') $$, 'QARVON_ENTRY_CANCELLED', 'cancelado não edita');

-- gerado por recorrência: travado
insert into public.receivables (id, organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2027-01-01', '2027-01-05', 10);
select throws_ok($$ select public.update_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', '{"amount":20}', 'motivo') $$, 'QARVON_GENERATED_LOCKED', 'valor gerado travado');
select throws_ok($$ select public.remove_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', 'DELETE', 'motivo') $$, 'QARVON_GENERATED_LOCKED', 'gerado não exclui');
select lives_ok($$ select public.update_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', '{"description":"Mensal 2"}', 'nome novo') $$, 'gerado aceita descrição');

-- importação: exclusão e reversão do lote
create temp table b as select public.import_financial_batch('ENTRIES', 'f.csv', 'h1', jsonb_build_array(
  jsonb_build_object('row',1,'type','EXPENSE','entry',jsonb_build_object('description','Imp','amount','50','category_id','00000000-0000-0000-0000-00000000cc02','competence_date','2026-12-01','due_date','2026-12-05')))) as id;
select is((select count(*)::int from public.import_batch_items where batch_id = (select id from b)), 1, 'lote importado');
select public.remove_financial_entry('EXPENSE', (select entity_id from public.import_batch_items where batch_id = (select id from b)), 'DELETE', 'importado errado');
select is((select count(*)::int from public.payables), 0, 'importado excluído');
select lives_ok($$ select public.revert_import_batch((select id from b)) $$, 'reversão de lote com item excluído não falha');

-- papéis e isolamento
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.update_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', '{"description":"s"}', 'sales') $$, '42501', 'SALES bloqueado');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ select public.remove_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', 'CANCEL', 'prod') $$, '42501', 'PRODUCTION bloqueado');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.remove_financial_entry('REVENUE', '00000000-0000-0000-0000-0000000000e1', 'CANCEL', 'outra org') $$, 'QARVON_NOT_FOUND', 'outra organização não alcança');
select is((select count(*)::int from public.financial_entry_audit), 0, 'auditoria isolada por organização');
select * from finish();
rollback;
