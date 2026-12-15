begin;
select plan(7);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.financial_accounts (id, organization_id, name, type, opening_balance, opening_date) values
  ('00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-000000000001', 'Reserva', 'RESERVE', 1000, '2027-01-01'),
  ('00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-000000000002', 'Outra', 'BANK', 0, '2027-01-01');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into public.account_reconciliations (organization_id, account_id, as_of, system_balance, informed_balance)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ac01', '2027-01-10', 1000, 950.50);
select is((select difference from public.account_reconciliations), -49.50::numeric, 'divergência calculada pelo banco');
select is((select count(*)::int from public.receivable_payments) + (select count(*)::int from public.payable_payments), 0, 'divergência não gera lançamento');
select throws_ok($$ update public.account_reconciliations set informed_balance = 1 $$, '42501', 'histórico não é editável');
select throws_ok($$ delete from public.account_reconciliations $$, '42501', 'histórico não é apagável');
select throws_ok($$ insert into public.account_reconciliations (organization_id, account_id, as_of, system_balance, informed_balance)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ac02', '2027-01-10', 0, 0) $$, '23503', 'conta de outra organização rejeitada');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.account_reconciliations), 0, 'SALES não enxerga conferências');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.account_reconciliations), 0, 'outra organização não enxerga');
select * from finish();
rollback;
