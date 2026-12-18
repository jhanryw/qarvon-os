begin;
select plan(39);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com'), ('00000000-0000-0000-0000-0000000000d1', 'p@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Ana', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo Lead', 1, 5, 'OPEN', true),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Reunião Agendada', 4, 40, 'OPEN', true);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"x1","name":"X","owner_profile_id":"00000000-0000-0000-0000-0000000000a1"}'::jsonb, '[]') $$, 'QARVON_NO_ACCESS', 'não-admin não cria tipo');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"x1","name":"X","owner_profile_id":"00000000-0000-0000-0000-0000000000a1"}'::jsonb, '[]') $$, 'QARVON_INVALID_OWNER', 'responsável de outra organização é recusado');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select slug from public.upsert_booking_type(null, '{"slug":"comercial","name":"Reunião comercial","owner_profile_id":"00000000-0000-0000-0000-0000000000a1","duration_minutes":30,"buffer_before_minutes":0,"buffer_after_minutes":15,"min_notice_hours":1,"max_days_ahead":30,"slot_interval_minutes":30,"daily_limit":2,"timezone":"America/Sao_Paulo","modality":"ONLINE","weekly_hours":{"1":[["09:00","12:00"]]}}'::jsonb, '[{"kind":"BLOCK","on_date":"2030-01-01"}]')), 'comercial', 'admin cria tipo');
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"comercial","name":"Outro","owner_profile_id":"00000000-0000-0000-0000-0000000000a1","duration_minutes":30,"buffer_before_minutes":0,"buffer_after_minutes":0,"min_notice_hours":1,"max_days_ahead":30,"slot_interval_minutes":30,"timezone":"America/Sao_Paulo","modality":"ONLINE"}'::jsonb, '[]') $$, '23505', 'slug é único');
select is((select count(*)::int from public.booking_type_exceptions), 1, 'exceção gravada');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.booking_types), 0, 'outra organização não lê tipos');
reset role;

create temp table t0 as select (date_trunc('day', (now() at time zone 'America/Sao_Paulo') + interval '4 days') + interval '10 hours') at time zone 'America/Sao_Paulo' s;
create temp table b1 as select public.create_public_booking('comercial', (select s from t0), (select s + interval '30 minutes' from t0), 'idem-key-0001', '{"name":"Maria","email":"Maria@Teste.com","phone":"(11) 99999-0001"}', null, '{"utm_source":"meta"}', 'mgmt-hash-1') j;
select is((select j->>'duplicate' from b1), 'false', 'reserva criada');
select is((select count(*)::int from public.appointments where source = 'PUBLIC_BOOKING' and status = 'CONFIRMED'), 1, 'compromisso na agenda');
select is((select invitee_email from public.public_bookings), 'maria@teste.com', 'e-mail normalizado');
select is((select ps.name from public.leads l join public.pipeline_stages ps on ps.id = l.stage_id), 'Reunião Agendada', 'lead avança para Reunião Agendada');
select is((select attribution->>'utm_source' from public.public_bookings), 'meta', 'atribuição preservada');
select is((public.create_public_booking('comercial', (select s from t0), (select s + interval '30 minutes' from t0), 'idem-key-0001', '{"name":"Maria","email":"maria@teste.com"}', null, '{}', 'mgmt-hash-1'))->>'duplicate', 'true', 'mesma chave é idempotente');
select is((select count(*)::int from public.appointments), 1, 'idempotência não duplica compromisso');
select throws_ok($$ select public.create_public_booking('comercial', (select s from t0), (select s + interval '30 minutes' from t0), 'idem-key-0002', '{"name":"Joao","email":"j@x.com"}', null, '{}', 'mgmt-hash-2') $$, 'QARVON_BOOKING_SLOT_UNAVAILABLE', 'mesmo horário não é reservado duas vezes');
select throws_ok($$ select public.create_public_booking('comercial', (select s + interval '30 minutes' from t0), (select s + interval '60 minutes' from t0), 'idem-key-0003', '{"name":"Joao","email":"j@x.com"}', null, '{}', 'mgmt-hash-3') $$, 'QARVON_BOOKING_SLOT_UNAVAILABLE', 'intervalo de segurança após a reunião é respeitado');
select throws_ok($$ select public.create_public_booking('comercial', (select s + interval '2 hours' from t0), (select s + interval '2 hours 45 minutes' from t0), 'idem-key-0004', '{"name":"Joao","email":"j@x.com"}', null, '{}', 'mgmt-hash-4') $$, 'QARVON_BOOKING_SLOT_UNAVAILABLE', 'duração diferente da configurada é recusada');
select throws_ok($$ select public.create_public_booking('comercial', now(), now() + interval '30 minutes', 'idem-key-0005', '{"name":"Joao","email":"j@x.com"}', null, '{}', 'mgmt-hash-5') $$, 'QARVON_BOOKING_SLOT_UNAVAILABLE', 'antecedência mínima respeitada');
select throws_ok($$ select public.create_public_booking('comercial', (select s + interval '3 hours' from t0), (select s + interval '3 hours 30 minutes' from t0), 'idem-key-0006', '{"name":"Joao","email":"invalido"}', null, '{}', 'mgmt-hash-6') $$, 'QARVON_INVALID_INPUT', 'e-mail inválido é recusado');
select public.create_public_booking('comercial', (select s + interval '2 hours' from t0), (select s + interval '2 hours 30 minutes' from t0), 'idem-key-0007', '{"name":"Ana2","email":"a2@x.com"}', null, '{}', 'mgmt-hash-7');
select throws_ok($$ select public.create_public_booking('comercial', (select s + interval '5 hours' from t0), (select s + interval '5 hours 30 minutes' from t0), 'idem-key-0008', '{"name":"Ana3","email":"a3@x.com"}', null, '{}', 'mgmt-hash-8') $$, 'QARVON_BOOKING_SLOT_UNAVAILABLE', 'limite diário respeitado');

-- reagendar / cancelar pelo link opaco
select public.reschedule_booking_by_manage_token('mgmt-hash-1', (select s + interval '1 day' from t0), (select s + interval '1 day 30 minutes' from t0));
select is((select reschedule_count from public.public_bookings where manage_token_hash = 'mgmt-hash-1'), 1, 'reagendamento contado e sem novo compromisso');
select is((select count(*)::int from public.appointments), 2, 'reagendar não cria compromisso duplicado');
select public.cancel_booking_by_manage_token('mgmt-hash-1', null);
select is((select status from public.public_bookings where manage_token_hash = 'mgmt-hash-1'), 'CANCELLED', 'cancelamento reflete na reserva');
select is((public.cancel_booking_by_manage_token('mgmt-hash-1', null))->>'already', 'true', 'cancelar de novo é idempotente');
select throws_ok($$ select public.reschedule_booking_by_manage_token('mgmt-hash-1', (select s + interval '2 days' from t0), (select s + interval '2 days 30 minutes' from t0)) $$, 'QARVON_BOOKING_LINK_INVALID', 'reserva cancelada não reagenda');
select throws_ok($$ select public.reschedule_booking_by_manage_token('hash-inexistente', (select s from t0), (select s + interval '30 minutes' from t0)) $$, 'QARVON_BOOKING_LINK_INVALID', 'token inválido');

-- formulário concluído → link opaco → reserva ligada à PRÓPRIA sessão
create temp table fr as select public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f1","slug":"porcelanato","niche":"P","version":"1","scheduling":{"mode":"native","bookingType":"comercial"},"questions":[{"id":"name"}]}') j;
select public.ingest_form_event((select (j->>'version_id')::uuid from fr), 'sess-1', '{"event_id":"q:sess-1","content_hash":"q1","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"client_updated_at":"2026-01-01T10:10:00Z","answers":{"name":"Carla","whatsapp_e164":"+5511988887777"},"attribution":{"utm_source":"meta","utm_campaign":"c1"}}');
select public.ingest_form_event((select (j->>'version_id')::uuid from fr), 'sess-2', '{"event_id":"p:sess-2","content_hash":"p1","event_type":"form_progress","qualification_status":"pending","step_index":1,"client_updated_at":"2026-01-01T10:10:00Z","answers":{"name":"Incompleto"}}');
select is((public.issue_booking_session_link('porcelanato', 'sess-2', 'link-pending', now() + interval '1 day'))->>'error', 'not_qualified', 'sessão incompleta não recebe link');
select is((public.issue_booking_session_link('porcelanato', 'sess-1', 'link-hash-1', now() + interval '1 day'))->>'booking_type_slug', 'comercial', 'sessão concluída recebe link do tipo configurado');
select is(public.issue_booking_session_link('porcelanato', 'sess-inexistente', 'link-x', now() + interval '1 day'), null, 'sessão de terceiros/inexistente não recebe link');
select is((public.get_booking_session_context('link-hash-1'))->>'name', 'Carla', 'dados do formulário reaproveitados via token opaco');
select is(public.get_booking_session_context('hash-qualquer'), null, 'token desconhecido não devolve dados');
create temp table b2 as select public.create_public_booking('comercial', (select s + interval '6 hours' from t0), (select s + interval '6 hours 30 minutes' from t0), 'idem-key-0010', '{"name":"Carla","email":"carla@x.com"}', 'link-hash-1', '{"utm_medium":"cpc"}', 'mgmt-hash-10') j;
select is((select form_session_id is not null from public.public_bookings where idempotency_key = 'idem-key-0010'), true, 'reserva ligada à sessão do formulário');
select is((select lead_id::text from public.public_bookings where idempotency_key = 'idem-key-0010'), (select lead_id::text from public.form_sessions where session_key = 'sess-1'), 'reutiliza o lead da sessão (sem duplicar)');
select is((select attribution->>'utm_source' || '/' || (attribution->>'utm_medium') from public.public_bookings where idempotency_key = 'idem-key-0010'), 'meta/cpc', 'atribuição original da sessão preservada');
select throws_ok($$ select public.create_public_booking('comercial', (select s + interval '1 day 7 hours' from t0), (select s + interval '1 day 7 hours 30 minutes' from t0), 'idem-key-0011', '{"name":"X","email":"x@x.com"}', 'link-inexistente', '{}', 'mgmt-hash-11') $$, 'QARVON_BOOKING_LINK_INVALID', 'token de sessão inválido é recusado');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((public.forms_scheduling_funnel(current_date - 1, current_date + 1, null, null, null))->>'confirmed', '1', 'funil: reunião confirmada via formulário');
reset role;
select is(public.rate_limit_hit('t:1', 2), true, 'rate limit: 1ª ok');
select is(public.rate_limit_hit('t:1', 2), true, 'rate limit: 2ª ok');
select is(public.rate_limit_hit('t:1', 2), false, 'rate limit: 3ª bloqueada (compartilhado no banco)');
select is(public.rate_limit_hit('t:2', 2), true, 'rate limit: chave independente');
select finish();
rollback;
