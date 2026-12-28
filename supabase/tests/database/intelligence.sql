begin;
select plan(9);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.clients (id, organization_id, trade_name) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'Loja');
insert into public.notification_occurrences (organization_id, client_id, type, subject, severity, title, body)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'SYNC_FAILED', 's', 'CRITICAL', 't', 'b');
select throws_ok($$ insert into public.notification_occurrences (organization_id, client_id, type, subject, severity, title, body) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'SYNC_FAILED', 's', 'CRITICAL', 't', 'b') $$, '23505', null, 'uma ocorrência aberta por assunto');
select throws_ok($$ insert into public.client_notification_settings (client_id, organization_id) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000002') $$, '23503', null, 'cliente de outra organização é recusado');

set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select lives_ok($$ insert into public.notification_settings (organization_id) values ('00000000-0000-0000-0000-000000000001') $$, 'ADMIN configura');
select is((select count(*)::int from public.notification_occurrences), 1, 'ADMIN vê as ocorrências');
select throws_ok($$ update public.notification_occurrences set body = 'z' $$, '42501', null, 'ocorrência não é editável pela sessão');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.notification_occurrences) + (select count(*)::int from public.notification_settings), 0, 'SALES não vê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.notification_occurrences) + (select count(*)::int from public.notification_settings), 0, 'outra organização não vê');
reset role;

insert into public.pipelines (id, organization_id, name, is_default, active) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'P', true, true) on conflict do nothing;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
reset role;
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, stage_type) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', (select id from public.pipelines where organization_id = '00000000-0000-0000-0000-000000000001' and is_default), 'Extra', 90, 'OPEN');
insert into public.leads (id, organization_id, pipeline_id, stage_id, name) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', (select pipeline_id from public.pipeline_stages where id = '00000000-0000-0000-0000-0000000000e1'), '00000000-0000-0000-0000-0000000000e1', 'Ana');
set constraints all immediate;
select is((select kind from public.notification_outbox where ref_id = '00000000-0000-0000-0000-0000000000f1'), 'LEAD_ADDED', 'lead manual ou de integração entra na fila');
select is((select count(*)::int from public.notification_outbox where dedupe_key = 'lead:00000000-0000-0000-0000-0000000000f1'), 1, 'um aviso por lead');
select * from finish();
rollback;
