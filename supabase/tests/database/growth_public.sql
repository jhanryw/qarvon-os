begin;
select plan(22);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'p@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000002', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo', 1, 5, 'OPEN', true),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000002', '10000000-0000-4000-8000-000000000002', 'Novo', 1, 5, 'OPEN', true);
set local session_replication_role = replica;
insert into public.lead_sources (id, organization_id, name, active) values ('30000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'S', true);
insert into public.leads (id, organization_id, pipeline_id, stage_id, name, whatsapp, whatsapp_normalized) values
  ('40000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'LA', '+5511900000001', '+5511900000001'),
  ('40000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000002', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'LB', '+5511900000002', '+5511900000002');
set local session_replication_role = origin;
grant all on all tables in schema public to authenticated; revoke insert, update, delete on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

create temp table bm as select
  public.upsert_growth_benchmark(null, '{"niche":"Saude","metric":"CPL","value":"22","metric_definition":"CPL","source_kind":"MARKET_RESEARCH","source":"Estudo X","reference_date":"2026-12-01","confidence":"MEDIUM","sample_size":"500","origin_class":"EXTERNAL_MARKET"}'::jsonb) ok_id,
  public.upsert_growth_benchmark(null, '{"niche":"Saude","metric":"CLOSE_RATE","value":"0.2","metric_definition":"d","source_kind":"MANUAL_ASSUMPTION","source":"demo","reference_date":"2026-12-01","confidence":"LOW","is_demo":true}'::jsonb) demo_id;
grant all on bm to public;
select throws_ok($$ select public.set_growth_benchmark_public((select demo_id from bm), true) $$, 'QARVON_INVALID_INPUT', 'benchmark fictício não pode ser público');
select public.set_growth_benchmark_public((select ok_id from bm), true);

-- configuração
select throws_ok($$ select public.save_growth_public_config('{"enabled":true,"niches":[]}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'não habilita sem nichos');
select public.save_growth_public_config('{"enabled":true,"niches":[{"key":"saude","label":"Saúde"}],"texts":{"title":"Calculadora"},"forward_mode":"ON_CONTACT","notice_version":"1","notice_text":"Usaremos seus dados para enviar o relatório.","promotional_option":true}'::jsonb);
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.save_growth_public_config('{}'::jsonb) $$, 'QARVON_FORBIDDEN', 'SALES não configura a calculadora pública');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.save_growth_public_config('{"enabled":true,"niches":[{"key":"x","label":"X"}]}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'só uma organização pode publicar a calculadora');
select throws_ok($$ select public.calc_start_session('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{}') $$, '42501', 'visitante autenticado não chama RPC pública diretamente');

reset role; set local role service_role;
select is((select jsonb_array_length(public.calc_get_public_config()->'benchmarks')), 1, 'só referências aprovadas são públicas');
select is((public.calc_get_public_config()->'benchmarks'->0) ? 'import_ref', true, 'estrutura pública sem origem interna');
select is((select count(*)::int from public.leads where name in ('Ana','Ana B','Bia')), 0, 'visitante anônimo não cria lead');
select public.calc_start_session('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"utm_source":"meta","utm_campaign":"C1","organization_id":"x","evil":"y"}'::jsonb);
select is((select attribution from public.calc_sessions where token_hash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), '{"utm_source":"meta","utm_campaign":"C1"}'::jsonb, 'atribuição filtrada por lista fixa');
select is((select organization_id from public.calc_sessions where token_hash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), '00000000-0000-0000-0000-000000000001'::uuid, 'organização derivada da configuração');
select throws_ok($$ select public.calc_capture_contact('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"name":"Ana","whatsapp":"11912345678"}', '{"notice_version":"1"}', '1111111111111111111111111111111111111111111111111111111111111111', now() + interval '7 days') $$, 'QARVON_INVALID_INPUT', 'contato exige simulação concluída');
select public.calc_save_simulation('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'saude', 'Clínica X', 'INVESTMENT', '{"mediaInvestment":5000}', '{}', '{"BASE":{"mediaInvestment":5000}}', '[]', 'growth-1.1.0');
select throws_ok($$ select public.calc_capture_contact('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"name":"Ana","whatsapp":"11912345678"}', '{"notice_version":"9"}', '1111111111111111111111111111111111111111111111111111111111111111', now() + interval '7 days') $$, 'QARVON_INVALID_INPUT', 'aviso de outra versão é recusado');
select is((public.calc_capture_contact('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"name":"Ana","whatsapp":"11912345678"}', '{"notice_version":"1","promotional":true}', '1111111111111111111111111111111111111111111111111111111111111111', now() + interval '7 days'))->>'crm_status', 'LINKED_NEW', 'contato cria lead novo');
-- segundo visitante, mesmo telefone
select public.calc_start_session('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '{}');
select public.calc_save_simulation('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'saude', null, 'TARGET', '{}', '{}', '{"BASE":{}}', '[]', 'growth-1.1.0');
select is((public.calc_capture_contact('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '{"name":"Ana B","whatsapp":"11912345678"}', '{"notice_version":"1"}', '2222222222222222222222222222222222222222222222222222222222222222', now() + interval '7 days'))->>'crm_status', 'LINKED_EXISTING', 'duplicidade: reaproveita o lead aberto');
select is((select count(*)::int from public.leads where name in ('Ana','Ana B','Bia')), 1, 'um único lead para o mesmo telefone');
select is((select consent_promotional from public.calc_sessions where token_hash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), true, 'preferência promocional registrada');
select is((select count(*)::int from public.calc_sessions where token_hash in ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') and lead_id is not null), 2, 'ambas as sessões vinculadas ao lead');

-- relatório por token
select is((public.calc_get_report_data('1111111111111111111111111111111111111111111111111111111111111111')->>'company'), 'Clínica X', 'relatório por token válido');
select is(public.calc_get_report_data('3333333333333333333333333333333333333333333333333333333333333333'), null, 'token inexistente não revela nada');
update public.calc_sessions set report_expires_at = now() - interval '1 minute' where report_token_hash = '1111111111111111111111111111111111111111111111111111111111111111';
select is(public.calc_get_report_data('1111111111111111111111111111111111111111111111111111111111111111'), null, 'token expirado');

-- critérios de encaminhamento
reset role; set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.save_growth_public_config('{"enabled":true,"niches":[{"key":"saude","label":"Saúde"}],"forward_mode":"ON_THRESHOLD","forward_min_investment":"10000"}'::jsonb);
reset role; set local role service_role;
select public.calc_start_session('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', '{}');
select public.calc_save_simulation('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 'saude', null, 'INVESTMENT', '{"mediaInvestment":3000}', '{}', '{"BASE":{"mediaInvestment":3000}}', '[]', 'growth-1.1.0');
select is((public.calc_capture_contact('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', '{"name":"Bia","whatsapp":"11988887777"}', '{}', '3333333333333333333333333333333333333333333333333333333333333333', now() + interval '7 days'))->>'crm_status', 'NOT_FORWARDED', 'abaixo do critério: contato registrado sem lead');

reset role; set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((public.calc_analytics('2020-01-01', '2099-01-01'))->>'sessions', '3', 'analytics: sessões');
select * from finish();
rollback;
