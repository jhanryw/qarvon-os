-- B21, migration 20261214100300. Executar com: supabase test db
begin;
select plan(9);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'Org A');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'sales@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Admin', 'admin@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Sales', 'sales@example.com', 'SALES');
insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'Comercial'),
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-000000000001', 'Interna');
insert into public.contracts (organization_id, client_id, title, billing_type, monthly_value) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01', 'C', 'RECURRING', 100);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
select throws_ok($$ update public.clients set is_internal = true where id = '00000000-0000-0000-0000-00000000ca02' $$,
  'QARVON_FORBIDDEN', 'SALES não classifica conta');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select throws_ok($$ update public.clients set is_internal = true where id = '00000000-0000-0000-0000-00000000ca01' $$,
  'QARVON_CLIENT_HAS_COMMERCIAL_HISTORY', 'cliente com histórico comercial não vira interno');
update public.clients set is_internal = true where id = '00000000-0000-0000-0000-00000000ca02';
select is((select count(*)::int from public.client_classification_history where is_internal), 1, 'mudança auditada');
select is((select changed_by from public.client_classification_history), '00000000-0000-0000-0000-0000000000a1'::uuid, 'com autor');
select throws_ok($$ insert into public.contracts (organization_id, client_id, title, billing_type, monthly_value)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca02', 'X', 'RECURRING', 1) $$,
  'QARVON_INTERNAL_CLIENT', 'sem contrato');
select throws_ok($$ insert into public.receivables (organization_id, client_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca02', 'X', '2026-01-01', '2026-01-01', 1) $$,
  'QARVON_INTERNAL_CLIENT', 'sem recebível');
insert into public.payables (organization_id, client_id, supplier_name, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca02', 'F', 'Custo', '2026-01-01', '2026-01-01', 1);
select is((select count(*)::int from public.payables), 1, 'custo de conta interna é permitido');
select throws_ok($$ delete from public.client_classification_history $$, '42501', null, 'histórico não é apagado pela API');
update public.clients set is_internal = false where id = '00000000-0000-0000-0000-00000000ca02';
select is((select count(*)::int from public.client_classification_history), 2, 'desfazer também é auditado');
select * from finish();
rollback;
