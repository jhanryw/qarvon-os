begin;
select plan(6);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
set local role service_role;
select lives_ok($$ insert into public.whatsapp_messages (organization_id, created_by, recipient, template_name, template_language, status, meta_message_id) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '5511999990000', 'hello_world', 'en_US', 'ACCEPTED', 'wamid.1') $$, 'servidor grava');
reset role;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.whatsapp_messages), 1, 'ADMIN lê o histórico da própria organização');
select throws_ok($$ insert into public.whatsapp_messages (organization_id, created_by, recipient, template_name, template_language, status) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '5511999990000', 'x', 'en_US', 'ACCEPTED') $$, '42501', null, 'navegador não grava, nem ADMIN');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.whatsapp_messages), 0, 'ADMIN de outra organização não lê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.whatsapp_messages), 0, 'SALES não lê');
reset role; set local role anon;
select throws_ok($$ select 1 from public.whatsapp_messages $$, '42501', null, 'anônimo sem acesso');
select * from finish();
rollback;
