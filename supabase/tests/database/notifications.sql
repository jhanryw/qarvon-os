begin;
select plan(9);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000a4', 'p@x.com'), ('00000000-0000-0000-0000-0000000000a1', 'a@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION');
insert into public.notifications (organization_id, profile_id, topic, severity, title, body, url, dedupe_key) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'BUDGET', 'CRITICAL', 't', 'b', '/x', 'k');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select lives_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/abc', 'p', 'a', 'Android') $$, 'registra o próprio aparelho');
select is((select count(*)::int from public.notifications), 1, 'vê as próprias');
select throws_ok($$ select p256dh from public.push_subscriptions $$, '42501', null, 'chaves do aparelho não são legíveis');
select throws_ok($$ update public.notifications set body = 'z' $$, '42501', null, 'conteúdo não é editável');
select throws_ok($$ insert into public.notifications (organization_id, profile_id, topic, severity, title, body, url, dedupe_key) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'TEST', 'INFO', 't', 'b', '/x', 'z') $$, '42501', null, 'usuário não cria notificação');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.notifications), 0, 'ADMIN não lê as de outra pessoa');
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/abc', 'outra', 'chave', 'x') $$, 'P0001', 'QARVON_FORBIDDEN', 'endpoint alheio com outras chaves é recusado');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/p', 'p', 'a', 'x') $$, 'P0001', 'QARVON_FORBIDDEN', 'PRODUCTION não registra');
reset role; update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000a3';
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.notifications), 0, 'desativado não lê');
select * from finish();
rollback;
