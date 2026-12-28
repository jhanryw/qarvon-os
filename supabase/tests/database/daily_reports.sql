begin;
select plan(7);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES');
insert into public.clients (id, organization_id, trade_name) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'Loja');
insert into public.client_daily_reports (organization_id, client_id, report_date, push_body, internal_text, full_text)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '2027-01-20', 'p', 'i', 'f');
select throws_ok($$ insert into public.client_daily_reports (organization_id, client_id, report_date, push_body, internal_text, full_text) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '2027-01-20', 'p', 'i', 'f') $$, '23505', null, 'um relatório por cliente e dia');
select throws_ok($$ insert into public.client_daily_reports (organization_id, client_id, report_date, push_body, internal_text, full_text) values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', '2027-01-21', 'p', 'i', 'f') $$, '23503', null, 'cliente de outra organização é recusado');
select is((select data_type::text from information_schema.columns where table_schema = 'public' and table_name = 'ad_metrics_daily' and column_name = 'link_clicks'), 'bigint', 'cliques no link');
select ok(position('link_clicks' in pg_get_functiondef('public.meta_sync_commit(uuid,uuid,text,jsonb,jsonb,integer,integer,date,date,integer)'::regprocedure)) > 0
  and not has_function_privilege('authenticated', 'public.meta_sync_commit(uuid,uuid,text,jsonb,jsonb,integer,integer,date,date,integer)', 'execute'), 'gravação da sincronização atualizada e ainda fechada');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.client_daily_reports), 1, 'ADMIN vê');
select throws_ok($$ update public.client_daily_reports set full_text = 'x' $$, '42501', null, 'sessão não edita');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.client_daily_reports), 0, 'SALES não vê');
reset role;
select * from finish();
rollback;
