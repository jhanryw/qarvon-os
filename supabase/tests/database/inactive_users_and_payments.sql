-- B02 (usuário inativo) e correções de register_*_payment (B05/B06),
-- migration 20261213100000.
-- Executar com: supabase test db
begin;
select plan(13);

insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'Org A');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'user-a@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'User A', 'user-a@example.com', 'ADMIN');
insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'Cliente');
insert into public.financial_accounts (id, organization_id, name, type, active) values
  ('00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-000000000001', 'Banco', 'BANK', true),
  ('00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-000000000001', 'Antiga', 'BANK', false);
insert into public.receivables (id, organization_id, client_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-00000000ca01', 'Mensalidade', '2026-01-01', '2026-01-10', 100);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select is((select count(*)::int from public.clients), 1, 'ativo lê os dados da organização');

select throws_ok(
  $$ select public.register_receivable_payment('00000000-0000-0000-0000-00000000ee01',
       '00000000-0000-0000-0000-00000000ac02', 100, '2026-01-10', null) $$,
  'QARVON_ACCOUNT_INACTIVE', 'conta inativa não recebe movimentação');

select public.register_receivable_payment('00000000-0000-0000-0000-00000000ee01',
  '00000000-0000-0000-0000-00000000ac01', 100, '2026-01-10', null);
select public.reverse_receivable_payment((select id from public.receivable_payments limit 1));
select is(
  (select status::text from public.register_receivable_payment('00000000-0000-0000-0000-00000000ee01',
     '00000000-0000-0000-0000-00000000ac01', 100, '2026-01-11', null)),
  'PAID', 'após estorno é possível registrar o recebimento correto');

reset role;
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;

select is((select count(*)::int from public.clients), 0, 'inativo não lê clientes');
select is((select count(*)::int from public.receivables), 0, 'inativo não lê recebíveis');
select is((select count(*)::int from public.organizations), 0, 'inativo não lê a organização');
select is((select count(*)::int from public.profiles), 1, 'inativo lê somente o próprio profile');
select throws_ok(
  $$ insert into public.clients (organization_id, trade_name)
     values ('00000000-0000-0000-0000-000000000001', 'Intruso') $$,
  '42501', null, 'inativo não insere');

update public.clients set trade_name = 'Alterado';
select throws_ok(
  $$ select public.cancel_appointment('00000000-0000-0000-0000-00000000dd01', 'x') $$,
  'QARVON_NO_ACCESS', 'inativo não cancela compromisso');
select throws_ok(
  $$ select public.create_public_booking_link('00000000-0000-0000-0000-00000000dd02', 'hash', now()) $$,
  'QARVON_NO_ACCESS', 'inativo não cria link de agendamento');
select throws_ok(
  $$ select public.disconnect_google_calendar() $$,
  'QARVON_NO_ACCESS', 'inativo não desconecta o calendário');

reset role;
select is((select trade_name from public.clients where id = '00000000-0000-0000-0000-00000000ca01'),
  'Cliente', 'update do inativo não teve efeito');
update public.profiles set active = true where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select is((select count(*)::int from public.clients), 1, 'reativado volta a ler');

select * from finish();
rollback;
