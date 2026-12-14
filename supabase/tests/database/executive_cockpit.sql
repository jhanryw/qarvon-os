-- Cockpit (20261215100000) e conta interna sem contratos (B21).
begin;
select plan(13);
insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'exec@example.com'), ('00000000-0000-0000-0000-0000000000a2', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'sales@example.com'), ('00000000-0000-0000-0000-0000000000a4', 'prod@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'other@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Exec', 'exec@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Admin', 'admin@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'Sales', 'sales@example.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'Prod', 'prod@example.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'Outro', 'other@example.com', 'ADMIN');
insert into public.executive_access (profile_id, organization_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002');
insert into public.job_runs (job_name, correlation_id, status) values ('financial-generation', gen_random_uuid(), 'SUCCESS');

-- conta interna usa produção, tráfego e verba sem contrato nem serviço
insert into public.clients (id, organization_id, trade_name, is_internal, briefing) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'Interna', true, 'briefing');
insert into public.production_stages (organization_id, name, position)
  values ('00000000-0000-0000-0000-000000000001', 'Ideia', 1);
insert into public.production_tasks (organization_id, client_id, stage_id, title)
  select organization_id, '00000000-0000-0000-0000-00000000ca01', id, 'Peça' from public.production_stages
   where organization_id = '00000000-0000-0000-0000-000000000001' order by position limit 1;
select is((select count(*)::int from public.production_tasks), 1, 'conta interna tem produção');
insert into public.ad_accounts (organization_id, client_id, meta_account_id, name, currency, timezone, status)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01', 'act_1', 'Conta', 'BRL', 'America/Fortaleza', 'ACTIVE');
select is((select count(*)::int from public.ad_accounts), 1, 'conta interna tem conta de anúncios');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into public.executive_goals (organization_id, metric_key, target, owner_profile_id, starts_on, ends_on)
  values ('00000000-0000-0000-0000-000000000001', 'MRR', 1000, '00000000-0000-0000-0000-0000000000a1', '2026-01-01', '2026-12-31');
select is((select count(*)::int from public.executive_goals), 1, 'executivo cria e lê metas');
select is((select count(*)::int from public.cockpit_job_status()), 1, 'executivo lê estado dos jobs');
select throws_ok($$ delete from public.executive_goals $$, '42501', null, 'meta não é apagada');
select throws_ok($$ update public.executive_goals set target = 1 $$, '42501', null, 'alvo não é reescrito');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
select is((select count(*)::int from public.executive_goals), 0, 'ADMIN sem concessão não lê');
select is((select count(*)::int from public.cockpit_job_status()), 0, 'ADMIN sem concessão sem jobs');
select throws_ok($$ insert into public.executive_goals (organization_id, metric_key, target, owner_profile_id, starts_on, ends_on)
  values ('00000000-0000-0000-0000-000000000001', 'MRR', 1, '00000000-0000-0000-0000-0000000000a2', '2026-01-01', '2026-01-31') $$,
  '42501', null, 'ADMIN sem concessão não grava');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.executive_goals), 0, 'SALES não lê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select is((select count(*)::int from public.executive_goals), 0, 'PRODUCTION não lê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.executive_goals), 0, 'executivo de outra organização não lê');
reset role;
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.executive_goals), 0, 'executivo desativado não lê');
select * from finish();
rollback;
