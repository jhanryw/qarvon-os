-- Série, importação e reversão (20261218100000).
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

select public.import_financial_batch('ENTRIES', 'a.csv', 'h1', '[{"row":1,"type":"REVENUE","entry":{"description":"Imp 1","amount":"100","competence_date":"2026-05-01","due_date":"2026-05-01"}},{"row":2,"type":"REVENUE","entry":{"description":"Imp 2","amount":"200","competence_date":"2026-05-01","due_date":"2026-05-01"},"account_id":"00000000-0000-0000-0000-00000000ac01","paid_at":"2026-05-01"}]');
select is((select count(*)::int from public.receivables), 2, 'lote importado');
select is((select count(*)::int from public.receivable_payments), 1, 'liquidação única');
select throws_ok($$ select public.import_financial_batch('ENTRIES', 'a.csv', 'h1', '[{"row":1,"type":"REVENUE","entry":{"description":"Imp 1","amount":"100","competence_date":"2026-05-01","due_date":"2026-05-01"}},{"row":2,"type":"REVENUE","entry":{"description":"Imp 2","amount":"200","competence_date":"2026-05-01","due_date":"2026-05-01"},"account_id":"00000000-0000-0000-0000-00000000ac01","paid_at":"2026-05-01"}]') $$, '23505', 'mesmo arquivo recusado');
select throws_ok($$ select public.import_financial_batch('ENTRIES', 'b.csv', 'h2', '[{"row":1,"type":"REVENUE","entry":{"description":"Imp 1","amount":"100","competence_date":"2026-05-01","due_date":"2026-05-01"}},{"row":2,"type":"REVENUE","entry":{"description":"Imp 2","amount":"200","competence_date":"2026-05-01","due_date":"2026-05-01"},"account_id":"00000000-0000-0000-0000-00000000ac01","paid_at":"2026-05-01"}]') $$, 'QARVON_DUPLICATE_ROW 1', 'duplicidade exige autorização');
select throws_ok($$ select public.import_financial_batch('OLD_TITLES', 'c.csv', 'h3', '[{"row":9,"type":"REVENUE","entry":{"description":"Imp 9","amount":"1","competence_date":"2027-02-01","due_date":"2027-02-01"}}]') $$, 'QARVON_INVALID_INPUT', 'antigo exige competência anterior a 2027');
select is((select count(*)::int from public.import_batches), 1, 'falha não deixa lote parcial');
select is((select public.revert_import_batch(id)->>'reverted' from public.import_batches), '1', 'reverte o não liquidado');
select is((select string_agg(status::text, ',' order by amount) from public.receivables), 'CANCELLED,PAID', 'liquidado preservado');

select public.import_financial_batch('OPENING_BALANCES', 'o.csv', 'h4', '[{"row":1,"account_id":"00000000-0000-0000-0000-00000000ac01","balance":"900","date":"2027-01-01"}]');
select public.import_financial_batch('LTV', 'l.csv', 'h5', '[{"row":1,"client_id":"00000000-0000-0000-0000-00000000c1a1","amount":"10","cutoff_date":"2027-01-01","source":"csv","relationship_started_at":"2025-01-01"}]');
select public.revert_import_batch(id) from public.import_batches where file_hash in ('h4','h5');
select is((select opening_balance from public.financial_accounts where id = '00000000-0000-0000-0000-00000000ac01'), null, 'abertura restaurada');
select is((select count(*)::int from public.client_ltv_records where reverted_at is null), 0, 'LTV revertido');
select is((select relationship_started_at from public.clients where id = '00000000-0000-0000-0000-00000000c1a1'), null, 'data de início restaurada');

insert into public.recurring_expense_templates (id, organization_id, kind, description, amount, due_day, starts_at)
  values ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-000000000001', 'REVENUE', 'Mensal', 100, 5, '2026-01-01');
select public.edit_recurrence('00000000-0000-0000-0000-00000000dd01', '2026-03-01', 'FOLLOWING', '{"amount":"200"}');
insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000dd01', 'Mensal', '2026-01-01', '2026-01-05', 100);
insert into public.receivables (organization_id, recurring_template_id, description, competence_date, due_date, amount)
  select '00000000-0000-0000-0000-000000000001', id, 'Mensal', (date_trunc('month', now()) + interval '2 month')::date, current_date, 200
  from public.recurring_expense_templates where amount = 200;
select is((select public.interrupt_recurrence_series('00000000-0000-0000-0000-00000000dd01')), 1, 'cancela só o futuro');
select is((select count(*)::int from public.recurring_expense_templates where active), 0, 'todos os trechos interrompidos');
select is((select status::text from public.receivables where competence_date = '2026-01-01'), 'PENDING', 'histórico preservado');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.import_financial_batch('ENTRIES', 'x', 'h9', '[{"row":1,"type":"REVENUE","entry":{"description":"Imp 1","amount":"1","competence_date":"2026-05-01","due_date":"2026-05-01"}}]') $$, '42501', 'SALES não importa');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ select public.interrupt_recurrence_series('00000000-0000-0000-0000-00000000dd01') $$, '42501', 'PRODUCTION não interrompe');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.import_batches), 0, 'outra organização não vê lotes');
select * from finish();
rollback;
