begin;
select plan(8);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'p@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
set local session_replication_role = replica;
insert into public.clients (id, organization_id, trade_name) values ('50000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'C'), ('50000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', 'D');
insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values
  ('60000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000002', 'act_2', 'D', 'BRL', 'America/Sao_Paulo', 'ACTIVE');
set local session_replication_role = origin;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select lives_ok($$ insert into public.performance_profiles (organization_id, client_id, label, result_kind) values ('00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'Varejo', 'LEADS') $$, 'SALES cria modelo');
select throws_ok($$ insert into public.performance_profiles (organization_id, client_id, ad_account_id, label, result_kind) values ('00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', 'X', 'LEADS') $$, 'P0001', 'QARVON_INVALID_INPUT', 'conta de outro cliente é recusada');
select throws_ok($$ insert into public.performance_settings (organization_id) values ('00000000-0000-0000-0000-000000000001') $$, '42501', null, 'SALES não altera parâmetros');
select throws_ok($$ insert into public.performance_reports (organization_id, report_date, revision, status, reevaluation, data) values ('00000000-0000-0000-0000-000000000001', '2026-12-15', 1, 'COMPLETE', true, '{}') $$, '42501', null, 'SALES não grava relatório');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select is((select count(*)::int from public.performance_profiles), 0, 'PRODUCTION não vê modelos');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.performance_profiles), 0, 'outra organização não vê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select lives_ok($$ insert into public.performance_reports (organization_id, report_date, revision, status, reevaluation, data) values ('00000000-0000-0000-0000-000000000001', '2026-12-15', 1, 'COMPLETE', true, '{}') $$, 'ADMIN registra reavaliação');
select throws_ok($$ update public.performance_reports set data = '{"x":1}' $$, '42501', null, 'relatório é imutável');
select * from finish();
rollback;
