begin;
select plan(22);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo', 1, 5, 'OPEN', true);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table t as select public.create_public_form('novo', 'Novo', '{"questions":[{"id":"name"}],"niche":"N"}') id;
grant all on t to public;
select is((select status from public.public_forms where id = (select id from t)), 'DRAFT', 'criado como rascunho');
select throws_ok($$ select public.create_public_form('novo', 'Outro', '{"questions":[]}') $$, 'QARVON_SLUG_TAKEN', 'slug duplicado');
select throws_ok($$ select public.publish_form_draft((select id from t), 'hash-velho') $$, 'QARVON_DRAFT_CHANGED', 'hash divergente não publica');
select public.publish_form_draft((select id from t), (select content_hash from public.public_form_versions where form_id = (select id from t) and status = 'DRAFT'));
select is((select public.get_form_for_edit((select id from t))->>'status'), 'PUBLISHED', 'publicado sem deploy');
select is((select config->>'version' from public.public_form_versions where form_id = (select id from t) and status = 'PUBLISHED'), 'v1', 'rótulo de versão gravado na config');

-- edição não altera a versão pública
select public.save_form_draft((select id from t), '{"questions":[{"id":"name"},{"id":"x"}],"niche":"N2"}', 'Novo 2', 'novo', null);
select is((select jsonb_array_length(config->'questions') from public.public_form_versions where form_id = (select id from t) and status = 'PUBLISHED'), 1, 'publicada intacta após editar rascunho');
select is((select count(*)::int from public.public_form_versions where form_id = (select id from t) and status = 'DRAFT'), 1, 'um rascunho');
select throws_ok($$ select public.save_form_draft((select id from t), '{"questions":[]}', 'x', 'outro-slug', null) $$, 'QARVON_SLUG_LOCKED', 'slug travado após publicar');

-- sessão iniciada na v1 continua na v1 após publicar v2
reset role;
create temp table pub as select public.get_published_form('novo') j;
select public.ingest_form_event((select (j->>'version_id')::uuid from pub), 'sess1', '{"event_id":"e1","content_hash":"h","event_type":"form_progress","qualification_status":"pending","step_index":0,"answers":{"name":"Ana"}}');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.publish_form_draft((select id from t), (select content_hash from public.public_form_versions where form_id = (select id from t) and status = 'DRAFT'));
reset role;
select is((select public.resolve_form_version('novo', 'sess1', 'v2')->>'label'), 'v1', 'sessão iniciada mantém v1');
select is((select public.resolve_form_version('novo', 'sess-nova', 'v2')->>'label'), 'v2', 'sessão nova usa v2');
select is((select count(*)::int from public.public_form_versions where status = 'SUPERSEDED'), 1, 'anterior vira SUPERSEDED');

set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.set_form_state((select id from t), 'UNPUBLISH');
reset role;
select is(public.get_published_form('novo'), null, 'despublicado some do público');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.set_form_state((select id from t), 'REPUBLISH');
-- rollback explícito
select public.restore_form_version((select id from t), (select id from public.public_form_versions where form_id = (select id from t) and label = 'v1'));
select is((select jsonb_array_length(config->'questions') from public.public_form_versions where form_id = (select id from t) and status = 'DRAFT'), 1, 'rollback copia v1 para o rascunho');
select public.publish_form_draft((select id from t), (select content_hash from public.public_form_versions where form_id = (select id from t) and status = 'DRAFT'));
select is((select label from public.public_form_versions where id = (select published_version_id from public.public_forms where id = (select id from t))), 'v3', 'rollback publica como nova versão');

-- duplicar: nova identidade, sem sessões
create temp table d as select public.duplicate_public_form((select id from t), 'copia', 'Cópia') id;
grant all on d to public;
select is((select count(*)::int from public.form_sessions where form_id = (select id from d)), 0, 'duplicata sem sessões');
select is((select slug from public.public_forms where id = (select id from d)), 'copia', 'novo slug');
select public.set_form_state((select id from d), 'ARCHIVE');
select throws_ok($$ select public.save_form_draft((select id from d), '{"questions":[]}', 'x', 'copia', null) $$, 'QARVON_ARCHIVED', 'arquivado não edita');

-- permissões e isolamento
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.create_public_form('s', 's', '{"questions":[]}') $$, 'QARVON_FORBIDDEN', 'SALES não cria');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.set_form_state((select id from t), 'ARCHIVE') $$, 'QARVON_NOT_FOUND', 'outra org não altera');

-- encaminhamento manual
reset role;
select public.ingest_form_event((select (public.get_published_form('novo')->>'version_id')::uuid), 'sess2', '{"event_id":"d1","content_hash":"h","event_type":"form_progress","qualification_status":"pending","step_index":1,"answers":{"name":"Bia","whatsapp_e164":"+5511999990009"}}');
select public.ingest_form_event((select (public.get_published_form('novo')->>'version_id')::uuid), 'sess3', '{"event_id":"p1","content_hash":"h","event_type":"form_progress","qualification_status":"pending","step_index":0,"answers":{"name":"Anon"}}');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is(public.forward_session_to_crm((select id from public.form_sessions where session_key = 'sess2')), 'LINKED_NEW', 'SALES encaminha identificado incompleto (desqualificado concluído já entra sozinho — 20270113100000)');
select throws_ok($$ select public.forward_session_to_crm((select id from public.form_sessions where session_key = 'sess2')) $$, 'QARVON_ALREADY_LINKED', 'não duplica');
select throws_ok($$ select public.forward_session_to_crm((select id from public.form_sessions where session_key = 'sess3')) $$, 'QARVON_NOT_IDENTIFIED', 'anônimo não encaminha');
select * from finish();
rollback;
