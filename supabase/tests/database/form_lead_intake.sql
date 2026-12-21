-- Captação ≠ qualificação (migration 20270113100000): toda submissão concluída com WhatsApp válido gera/vincula lead.
begin;
select plan(9);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com');
insert into public.profiles (id, organization_id, name, email, role) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo', 1, 5, 'OPEN', true);

set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table f1 as select public.create_public_form('com-crm', 'Com CRM', '{"questions":[{"id":"name"}],"niche":"N"}') id;
create temp table f2 as select public.create_public_form('sem-crm', 'Sem CRM', '{"questions":[{"id":"name"}],"niche":"N","crm":{"enabled":false}}') id;
grant all on f1, f2 to public;
select public.publish_form_draft((select id from f1), (select content_hash from public.public_form_versions where form_id = (select id from f1) and status = 'DRAFT'));
select public.publish_form_draft((select id from f2), (select content_hash from public.public_form_versions where form_id = (select id from f2) and status = 'DRAFT'));
reset role;
create temp table v as select (public.get_published_form('com-crm')->>'version_id')::uuid a, (public.get_published_form('sem-crm')->>'version_id')::uuid b;

-- desqualificado COM WhatsApp: vira lead, identificável, com observação
select public.ingest_form_event((select a from v), 's-desq', '{"event_id":"e1","content_hash":"h1","event_type":"form_disqualified","qualification_status":"disqualified","disqualification_reason":"sem_verba","step_index":3,"answers":{"name":"Dani","whatsapp_e164":"+5585999990001","email":"dani@x.com"}}');
select is((select count(*)::int from public.leads where name = 'Dani'), 1, 'desqualificado com contato vira lead');
select ok((select note from public.leads where name = 'Dani') like '%NÃO qualificado%sem_verba%', 'observação registra a não qualificação');
select is((select email from public.leads where name = 'Dani'), 'dani@x.com', 'e-mail mapeado');
-- qualificado
select public.ingest_form_event((select a from v), 's-qual', '{"event_id":"e2","content_hash":"h2","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"answers":{"name":"Quico","whatsapp_e164":"+5585999990002"}}');
select ok((select note from public.leads where name = 'Quico') like '%qualificado%', 'qualificado classificado');
-- em andamento (pending) NÃO vira lead
select public.ingest_form_event((select a from v), 's-pend', '{"event_id":"e3","content_hash":"h3","event_type":"form_progress","qualification_status":"pending","step_index":1,"answers":{"name":"Pedro","whatsapp_e164":"+5585999990003"}}');
select is((select count(*)::int from public.leads where name = 'Pedro'), 0, 'incompleto não vira lead');
-- sem WhatsApp: resposta preservada, sem lead
select public.ingest_form_event((select a from v), 's-nowa', '{"event_id":"e4","content_hash":"h4","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"answers":{"name":"Sem Zap"}}');
select is((select crm_status from public.form_sessions where session_key = 's-nowa'), 'SKIPPED_NO_PHONE', 'sem WhatsApp: pulado, sessão preservada');
-- reenvio do mesmo evento não duplica
select public.ingest_form_event((select a from v), 's-qual', '{"event_id":"e2","content_hash":"h2","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"answers":{"name":"Quico","whatsapp_e164":"+5585999990002"}}');
select is((select count(*)::int from public.leads where name = 'Quico'), 1, 'reenvio não duplica lead');
-- nova sessão do mesmo WhatsApp vincula ao lead aberto (sem duplicar)
select public.ingest_form_event((select a from v), 's-qual2', '{"event_id":"e5","content_hash":"h5","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"answers":{"name":"Quico","whatsapp_e164":"+5585999990002"}}');
select is((select count(*)::int from public.leads where name = 'Quico'), 1, 'mesmo WhatsApp vincula ao lead existente');
-- formulário que não alimenta o CRM
select public.ingest_form_event((select b from v), 's-nocrm', '{"event_id":"e6","content_hash":"h6","event_type":"form_qualified","qualification_status":"qualified","step_index":5,"answers":{"name":"Nada","whatsapp_e164":"+5585999990009"}}');
select is((select count(*)::int from public.leads where name = 'Nada'), 0, 'crm.enabled=false não cria lead');
select * from finish();
rollback;
