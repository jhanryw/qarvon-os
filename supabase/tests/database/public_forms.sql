begin;
select plan(27);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com'), ('00000000-0000-0000-0000-0000000000d1', 'p@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION');
insert into public.pipelines (id, organization_id, name, is_default, active) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo', 1, 5, 'OPEN', true),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Qualif', 2, 20, 'OPEN', true);

-- importação idempotente
create temp table r1 as select public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f1","slug":"sofa","niche":"Sofá","version":"2026-01","questions":[{"id":"name"}]}') j;
select is((select j->>'result' from r1), 'IMPORTED', 'importa');
select is((public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f1","slug":"sofa","niche":"Sofá","version":"2026-01","questions":[{"id":"name"}]}'))->>'result', 'UNCHANGED', 'reimportar igual é idempotente');
select is((public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f1","slug":"sofa","niche":"Sofá","version":"2026-02","questions":[{"id":"name"},{"id":"x"}]}'))->>'result', 'SKIPPED_EXISTS_DIFFERENT', 'não sobrescreve conteúdo diferente');
select throws_ok($$ select public.import_public_form('00000000-0000-0000-0000-000000000002', '{"id":"f1","slug":"sofa","version":"1","questions":[]}') $$, 'QARVON_SLUG_TAKEN', 'slug de outra org');
select is((select count(*)::int from public.public_form_versions), 1, 'uma versão');
select is((public.get_published_form('sofa'))->>'label', '2026-01', 'publicado resolve');
select is(public.get_published_form('nao-existe'), null, 'inexistente');
update public.public_forms set status = 'ARCHIVED';
select is(public.get_published_form('sofa'), null, 'arquivado não resolve');
update public.public_forms set status = 'PUBLISHED';
select throws_ok($$ update public.public_form_versions set config = '{}' $$, 'QARVON_VERSION_IMMUTABLE', 'versão publicada é imutável');

create temp table v as select (j->>'version_id')::uuid id from r1;
select public.ingest_form_event((select id from v), 's1', '{"event_id":"progress:s1:name","content_hash":"h1","event_type":"form_progress","qualification_status":"pending","step_index":1,"client_updated_at":"2026-01-01T10:00:00Z","answers":{"name":"Maria Teste"},"attribution":{"utm_source":"meta","utm_content":"ad1"}}');
select is((select count(*)::int from public.form_sessions), 1, 'sessão anônima criada');
select is((select count(*)::int from public.leads), 0, 'anônimo não vira lead');
select public.ingest_form_event((select id from v), 's1', '{"event_id":"progress:s1:name","content_hash":"h1","event_type":"form_progress","qualification_status":"pending","step_index":1,"client_updated_at":"2026-01-01T10:00:00Z","answers":{"name":"Maria Teste"}}');
select is((select count(*)::int from public.form_events), 1, 'reenvio idêntico não duplica');
select is((public.ingest_form_event((select id from v), 's1', '{"event_id":"progress:s1:name","content_hash":"h2","event_type":"form_progress","qualification_status":"pending","step_index":1,"client_updated_at":"2026-01-01T10:05:00Z","answers":{"name":"Maria Corrigida"}}'))->>'applied', 'true', 'correção legítima aplica');
select is((select contact_name from public.form_sessions), 'Maria Corrigida', 'resposta atualizada');
select public.ingest_form_event((select id from v), 's1', '{"event_id":"progress:s1:old","content_hash":"h0","event_type":"form_progress","qualification_status":"pending","step_index":0,"client_updated_at":"2026-01-01T09:00:00Z","answers":{"name":"Antigo"}}');
select is((select contact_name from public.form_sessions), 'Maria Corrigida', 'evento antigo não regride a sessão');
select is((select count(*)::int from public.form_events where not applied), 1, 'fora de ordem registrado sem aplicar');
select is((select attribution_first->>'utm_content' from public.form_sessions), 'ad1', 'origem inicial preservada');

-- qualificada identificada cria 1 oportunidade; reenvio com hash novo não cria outra
select public.ingest_form_event((select id from v), 's1', '{"event_id":"qualified:s1","content_hash":"q1","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"client_updated_at":"2026-01-01T10:10:00Z","answers":{"name":"Maria Corrigida","whatsapp_e164":"+5511999990001"}}');
select public.ingest_form_event((select id from v), 's1', '{"event_id":"qualified:s1","content_hash":"q2","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"client_updated_at":"2026-01-01T10:11:00Z","answers":{"name":"Maria Corrigida","whatsapp_e164":"+5511999990001"}}');
select is((select count(*)::int from public.leads), 1, 'uma oportunidade por sessão');
select is((select crm_status from public.form_sessions), 'LINKED_NEW', 'sessão ligada ao lead novo');

-- segunda sessão do mesmo telefone reaproveita o lead e não mexe na etapa
update public.leads set stage_id = '20000000-0000-4000-8000-000000000002';
select public.ingest_form_event((select id from v), 's2', '{"event_id":"qualified:s2","content_hash":"q1","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"client_updated_at":"2026-01-02T10:00:00Z","answers":{"name":"Maria","whatsapp_e164":"+5511999990001"}}');
select is((select count(*)::int from public.leads), 1, 'mesmo telefone não duplica lead');
select is((select stage_id::text from public.leads), '20000000-0000-4000-8000-000000000002', 'etapa trabalhada não é alterada');
select is((select count(*)::int from public.form_sessions where lead_id is not null), 2, 'jornadas separadas preservadas');

-- desqualificada CONCLUÍDA com WhatsApp também é captada como lead (regra 20270113100000: captação ≠ qualificação)
select public.ingest_form_event((select id from v), 's3', '{"event_id":"disqualified:s3:r","content_hash":"d1","event_type":"form_disqualified","qualification_status":"disqualified","disqualification_reason":"revenue_below_30000","step_index":3,"client_updated_at":"2026-01-02T11:00:00Z","answers":{"name":"Joao","whatsapp_e164":"+5511999990002"}}');
select is((select count(*)::int from public.leads), 2, 'desqualificada concluída com contato é captada (não perde o contato)');

-- acesso
set local role anon;
select throws_ok($$ select count(*) from public.form_sessions $$, '42501', 'anon não lê sessões');
select throws_ok($$ select public.ingest_form_event(gen_random_uuid(), 'x', '{}') $$, '42501', 'anon não executa ingestão');
reset role; set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.form_sessions), 0, 'outra org não vê sessões');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select is((select count(*)::int from public.form_sessions), 0, 'PRODUCTION não vê sessões');
select * from finish();
rollback;
