-- B10/B12, migration 20261214100400. Executar com: supabase test db
begin;
select plan(8);
insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@example.com', 'ADMIN');
insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'C');
insert into public.job_runs (job_name, correlation_id, status) values ('j', gen_random_uuid(), 'RUNNING');
select throws_ok($$ insert into public.job_runs (job_name, correlation_id, status) values ('j', gen_random_uuid(), 'RUNNING') $$,
  '23505', null, 'uma execução global por job');
insert into public.job_runs (job_name, organization_id, correlation_id, status) values
  ('j', '00000000-0000-0000-0000-000000000001', gen_random_uuid(), 'SUCCESS'),
  ('j', '00000000-0000-0000-0000-000000000002', gen_random_uuid(), 'SUCCESS');

select public.record_meta_marketing_alerts_system('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
  '[{"type":"SYNC_FAILED","context_key":"SYNC_FAILED","severity":"CRITICAL","message":"m"},
    {"type":"PACE_TOO_FAST","context_key":"PACE_TOO_FAST","severity":"WARNING","message":"m"}]', array['SYNC_FAILED','PACE_TOO_FAST']);
select public.record_meta_marketing_alerts_system('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
  '[{"type":"SYNC_FAILED","context_key":"SYNC_FAILED","severity":"CRITICAL","message":"m"}]', array['SYNC_FAILED']);
select is((select count(*)::int from public.meta_marketing_alerts), 2, 'reavaliar não duplica');
select is((select count(*)::int from public.meta_marketing_alerts where resolved_at is not null), 0, 'tipo não avaliado não é resolvido');
select public.record_meta_marketing_alerts_system('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
  '[]', array['SYNC_FAILED']);
select is((select count(*)::int from public.meta_marketing_alerts where resolved_at is not null), 1, 'resolve e preserva histórico');
select throws_ok($$ select public.record_meta_marketing_alerts_system('00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-00000000ca01', '[]', array['SYNC_FAILED']) $$, 'QARVON_INVALID_INPUT', 'cliente de outra organização');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.job_runs), 1, 'ADMIN vê só a própria organização');
select throws_ok($$ insert into public.job_runs (job_name, correlation_id, status) values ('x', gen_random_uuid(), 'SUCCESS') $$,
  '42501', null, 'API não grava execuções');
select throws_ok($$ select public.record_meta_marketing_alerts_system('00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-00000000ca01', '[]', array['SYNC_FAILED']) $$, '42501', null, 'RPC de sistema só service_role');
select * from finish();
rollback;
