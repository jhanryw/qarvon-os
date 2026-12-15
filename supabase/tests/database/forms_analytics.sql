begin;
select plan(26);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo', 1, 5, 'OPEN', true);

-- formulário publicado com 2 perguntas
select public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f","slug":"f","niche":"N","version":"1","questions":[{"id":"name","type":"text","question":"Nome"},{"id":"porte","type":"choice","question":"Porte","options":[{"value":"g","label":"G"},{"value":"m","label":"M"}]}]}');
create temp table ids as select (public.get_published_form('f')->>'form_id')::uuid f, (public.get_published_form('f')->>'version_id')::uuid v;
grant all on ids to public;
update public.public_forms set macro_niche = 'Saude', sub_niche = 'Odonto';

set local session_replication_role = replica;
insert into public.lead_sources (id, organization_id, name, active) values ('30000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'S', true);
insert into public.leads (id, organization_id, pipeline_id, stage_id, name, whatsapp, whatsapp_normalized) values
  ('40000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'L1', '+5511900000001', '+5511900000001'),
  ('40000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'L2', '+5511900000002', '+5511900000002');
-- sessões (started 2026-12-10); now-relative atividade
insert into public.form_sessions (organization_id, form_id, form_version_id, session_key, qualification_status, disqualification_reason, contact_whatsapp, whatsapp_normalized, current_step_index, answers, attribution_first, started_at, last_activity_at, lead_id, calendar_redirect_at)
select '00000000-0000-0000-0000-000000000001', (select f from ids), (select v from ids), k, st, rs, wa, wa, idx, ans::jsonb, attr::jsonb, '2026-12-10', last, lead, red from (values
  ('s1','qualified',null,'+5511900000001',2,'{"name":"A","porte":"g"}','{"utm_source":"meta","utm_campaign":"Camp1","utm_content":"AdA"}', now(), '40000000-0000-4000-8000-000000000001'::uuid, now()),
  ('s2','qualified',null,'+5511900000002',2,'{"name":"B","porte":"g"}','{"utm_source":"meta","utm_campaign":"Camp1","utm_content":"AdB"}', now(), '40000000-0000-4000-8000-000000000002'::uuid, null::timestamptz),
  ('s3','disqualified','porte_micro','+5511900000003',1,'{"name":"C","porte":"m"}','{"utm_source":"meta","utm_campaign":"Camp1","utm_content":"AdA"}', now(), null::uuid, null::timestamptz),
  ('s4','pending',null,'+5511900000004',1,'{"name":"D"}','{"utm_source":"meta","utm_campaign":"Camp2","utm_content":"AdC"}', now() - interval '3 days', null::uuid, null::timestamptz),
  ('s5','pending',null,null,0,'{}','{}', now(), null::uuid, null::timestamptz),
  ('s6','pending',null,null,1,'{"name":"E"}','{"utm_source":"meta","utm_campaign":"Camp1"}', now() - interval '3 days', null::uuid, null::timestamptz)
) t(k, st, rs, wa, idx, ans, attr, last, lead, red);
insert into public.ad_accounts (id, organization_id, meta_account_id, name, currency, timezone, status) values ('50000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'act1', 'Conta', 'BRL', 'America/Sao_Paulo', 'ACTIVE');
insert into public.campaigns (id, organization_id, ad_account_id, meta_id, name, status) values
  ('60000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'c1', 'Camp1', 'ACTIVE'),
  ('60000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'c2', 'Camp2', 'ACTIVE');
insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend) values
  ('00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'CAMPAIGN', '60000000-0000-4000-8000-000000000001', '2026-12-10', 'BRL', 1000),
  ('00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'CAMPAIGN', '60000000-0000-4000-8000-000000000001', '2026-12-11', 'BRL', 500),
  ('00000000-0000-0000-0000-000000000001', '50000000-0000-4000-8000-000000000001', 'CAMPAIGN', '60000000-0000-4000-8000-000000000002', '2026-12-10', 'BRL', 400);
insert into public.appointments (organization_id, title, starts_at, ends_at, lead_id, source, status, created_at) values
  ('00000000-0000-0000-0000-000000000001', 'R1', now() - interval '1 day', now() - interval '1 day' + interval '30 min', '40000000-0000-4000-8000-000000000001', 'INTERNAL', 'CONFIRMED', '2026-12-11'),
  ('00000000-0000-0000-0000-000000000001', 'R2', now() - interval '1 day', now() - interval '1 day' + interval '30 min', '40000000-0000-4000-8000-000000000002', 'INTERNAL', 'CONFIRMED', '2026-12-11'),
  ('00000000-0000-0000-0000-000000000001', 'R3', now() + interval '1 day', now() + interval '1 day' + interval '30 min', '40000000-0000-4000-8000-000000000002', 'INTERNAL', 'CONFIRMED', '2026-12-11');
insert into public.deals (organization_id, lead_id, mrr, tcv) values ('00000000-0000-0000-0000-000000000001', '40000000-0000-4000-8000-000000000001', 3000, 36000);
set local session_replication_role = origin;

set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table r as select public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'total', 24) j;
grant all on r to public;
select is((select (j->0->>'sessions')::int from r), 6, 'sessões');
select is((select (j->0->>'identified')::int from r), 4, 'contatos identificados');
select is((select (j->0->>'completed')::int from r), 3, 'concluídos');
select is((select (j->0->>'incomplete_leads')::int from r), 1, 'leads incompletos');
select is((select (j->0->>'qualified')::int || '/' || (j->0->>'disqualified')::int from r), '2/1', 'qualificados/desqualificados');
select is((select (j->0->>'abandoned')::int || '/' || (j->0->>'in_progress')::int from r), '2/1', 'abandono só após inatividade; ativa não é abandono');
select is((select (j->0->>'scheduled')::int from r), 2, 'agendamentos confirmados (por lead)');
select is((select j->0->>'spend' from r), '1900.00', 'investimento das campanhas vinculadas');
select is((select (j->0->>'won')::int || '/' || (j->0->>'mrr') from r), '1/3000.00', 'contrato e MRR');
select is((select (j->0->>'unmatched_campaign_sessions')::int from r), 0, 'sem campanhas sem vínculo');
select is((select e->>'mrr' from (select jsonb_array_elements(public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'campaign', 24)) e) x where e->>'key' = 'Camp2'), null, 'MRR indisponível (null) quando não há contrato');
select is((select e->>'spend' from (select jsonb_array_elements(public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'campaign', 24)) e) x where e->>'key' = 'Camp1'), '1500.00', 'gasto por campanha');
select is((select e->>'spend' from (select jsonb_array_elements(public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'campaign', 24)) e) x where e->>'key' = '(sem campanha)'), null, 'sem campanha: gasto indisponível, não zero');
select is((select count(*)::int from (select jsonb_array_elements(public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'ad', 24)) e) x where e->>'key' in ('AdA','AdB','AdC')), 3, 'comparação entre anúncios do mesmo formulário');

select public.set_appointment_attendance((select id from public.appointments where title = 'R1'), 'ATTENDED');
select public.set_appointment_attendance((select id from public.appointments where title = 'R2'), 'NO_SHOW');
select is((select (j->0->>'attended')::int || '/' || (j->0->>'no_show')::int from public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'total', 24) j), '1/1', 'comparecimento e não comparecimento');
select throws_ok($$ select public.set_appointment_attendance((select id from public.appointments where title = 'R3'), 'ATTENDED') $$, 'QARVON_INVALID_INPUT', 'não marca comparecimento de reunião futura');

-- por pergunta
create temp table q as select public.forms_question_funnel((select v from ids), '2026-12-01', '2026-12-31', 24) j;
grant all on q to public;
select is((select (j->'questions'->1->>'reached')::int || '/' || (j->'questions'->1->>'answered')::int from q), '5/3', 'conversão por pergunta (alcançou/respondeu)');
select is((select j->'questions'->1->'distribution'->>'g' from q), '2', 'distribuição de respostas');

-- preferências de contato (record_form_consent é só service_role)
reset role; set local role service_role;
select public.record_form_consent((select v from ids), 's1', '1', false);
select is((select string_agg(purpose || ':' || granted::text, ',' order by purpose) from public.form_consents), 'PROMOTIONAL:false,REQUEST_FOLLOWUP:true', 'consentimento: contato do pedido sim; promocional não');
select public.record_form_consent((select v from ids), 's1', '1', true);
select is((select granted from public.form_consents where purpose = 'PROMOTIONAL'), true, 'reenvio atualiza sem duplicar');
select throws_ok($$ select public.record_form_consent((select v from ids), 'inexistente', '1', true) $$, 'QARVON_NOT_FOUND', 'consentimento de sessão inexistente é rejeitado');
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.set_lead_contact_block('40000000-0000-4000-8000-000000000001', true, 'pediu para não ser contatado');
select is((select contact_blocked_at is not null from public.leads where id = '40000000-0000-4000-8000-000000000001'), true, 'CRM bloqueia contatos futuros');

-- agendamento nativo: alvo da sessão (service_role)
reset role; set local role service_role;
select is((select (public.get_session_booking_target((select slug from public.public_forms where id = (select f from ids)), 's3'))->>'qualified'), 'false', 'sessão desqualificada não pode agendar');

-- permissões e isolamento
reset role; set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'total', 24) $$, 'QARVON_FORBIDDEN', 'SALES não vê métricas financeiras');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select (public.forms_acquisition('2026-12-01', '2026-12-31', null, null, null, null, null, null, null, null, 'total', 24)) = '[]'::jsonb), true, 'outra organização não vê dados');
select * from finish();
rollback;
