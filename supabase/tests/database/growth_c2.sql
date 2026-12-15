begin;
select plan(17);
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
select public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"f","slug":"f","niche":"N","version":"1","questions":[{"id":"name","type":"text","question":"Nome"}]}');
select public.import_public_form('00000000-0000-0000-0000-000000000001', '{"id":"g","slug":"g","niche":"N2","version":"1","questions":[{"id":"name","type":"text","question":"Nome"}]}');
select public.import_public_form('00000000-0000-0000-0000-000000000002', '{"id":"h","slug":"h","niche":"N3","version":"1","questions":[{"id":"name","type":"text","question":"Nome"}]}');
create temp table fs as select (select id from public.public_forms where slug='f') f, (select id from public.public_forms where slug='g') g, (select id from public.public_forms where slug='h') h;
grant all on fs to public;

grant all on all tables in schema public to authenticated; revoke insert, update, delete on public.growth_benchmarks, public.growth_simulations, public.growth_simulation_revisions, public.growth_report_exports from authenticated;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

-- importação do OS: origem vem da classificação do formulário
select throws_ok($$ select public.import_growth_benchmark((select f from fs), '{"metric":"CPL","value":"10","period_start":"2026-11-01","period_end":"2026-11-30","metric_definition":"d","sample_size":"40","confidence":"LOW"}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'formulário sem classificação não é importável');
select public.set_form_campaign_class((select f from fs), 'B2B_ACQUISITION');
select public.set_form_campaign_class((select g from fs), 'CLIENT_DEMAND');
create temp table imp as select public.import_growth_benchmark((select f from fs), '{"metric":"CPL","value":"10","period_start":"2026-11-01","period_end":"2026-11-30","metric_definition":"gasto/contatos","sample_size":"40","confidence":"LOW","import_ref":{"identified":40}}'::jsonb) a,
  public.import_growth_benchmark((select g from fs), '{"metric":"CPL","value":"7","period_start":"2026-11-01","period_end":"2026-11-30","metric_definition":"gasto/contatos","sample_size":"40","confidence":"LOW"}'::jsonb) b;
grant all on imp to public;
select is((select origin_class from public.growth_benchmarks where id = (select a from imp)), 'OS_B2B_ACQUISITION', 'formulário B2B gera origem B2B');
select is((select origin_class from public.growth_benchmarks where id = (select b from imp)), 'OS_CLIENT_DEMAND', 'formulário de demanda gera origem de cliente');
select is(public.import_growth_benchmark((select f from fs), '{"metric":"CPL","value":"10","period_start":"2026-11-01","period_end":"2026-11-30","metric_definition":"x","sample_size":"40","confidence":"LOW"}'::jsonb), null, 'reimportar o mesmo período/métrica não duplica');
select throws_ok($$ select public.upsert_growth_benchmark(null, '{"niche":"X","metric":"CPL","value":"5","metric_definition":"d","source_kind":"OWN_CAMPAIGN","source":"s","reference_date":"2026-12-01","confidence":"LOW","origin_class":"OS_B2B_ACQUISITION"}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'cadastro manual não pode declarar origem OS');
select throws_ok($$ select public.import_growth_benchmark((select h from fs), '{}'::jsonb) $$, 'QARVON_NOT_FOUND', 'formulário de outra organização');

-- revisões
create temp table s1 as select public.save_growth_simulation(null, 'R1', null, 'N', null, 'INVESTMENT', 'growth-1.1.0', '{"v":1}', '{"r":1}', '{}', 'CLIENT_DEMAND', 'Empresa X', 'rec 1') id;
grant all on s1 to public;
select public.save_growth_simulation((select id from s1), 'R2', null, 'N', null, 'INVESTMENT', 'growth-1.1.0', '{"v":2}', '{"r":2}', '{}', 'CLIENT_DEMAND', 'Empresa X', 'rec 2');
select is((select count(*)::int from public.growth_simulation_revisions where simulation_id = (select id from s1)), 2, 'cada salvamento gera uma revisão');
select is((select name || ':' || (scenarios->>'v') from public.growth_simulation_revisions where simulation_id = (select id from s1) and revision = 1), 'R1:1', 'revisão antiga preserva premissas apresentadas');

-- arquivar / restaurar / excluir
select public.archive_growth_simulation((select id from s1), true);
select throws_ok($$ select public.save_growth_simulation((select id from s1), 'R3', null, 'N', null, 'INVESTMENT', 'v', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) $$, 'QARVON_ARCHIVED', 'arquivada não aceita nova revisão');
select public.archive_growth_simulation((select id from s1), false);
select throws_ok($$ select public.delete_growth_simulation((select id from s1)) $$, 'QARVON_HAS_DEPENDENCIES', 'não exclui simulação ativa');
select public.archive_growth_simulation((select id from s1), true);
select public.record_growth_report_export((select id from s1), 2);
select throws_ok($$ select public.delete_growth_simulation((select id from s1)) $$, 'QARVON_HAS_DEPENDENCIES', 'relatório exportado bloqueia exclusão');

create temp table s2 as select public.save_growth_simulation(null, 'Livre', null, 'N', null, 'TARGET', 'v', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) id;
grant all on s2 to public;
select public.archive_growth_simulation((select id from s2), true);
select public.delete_growth_simulation((select id from s2));
select is((select count(*)::int from public.growth_simulations where id = (select id from s2)) + (select count(*)::int from public.growth_simulation_revisions where simulation_id = (select id from s2)), 0, 'exclusão sem dependências remove simulação e revisões');
create temp table s3 as select public.save_growth_simulation(null, 'Com lead', '40000000-0000-4000-8000-000000000001', 'N', null, 'TARGET', 'v', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) id;
grant all on s3 to public;
select public.archive_growth_simulation((select id from s3), true);
select throws_ok($$ select public.delete_growth_simulation((select id from s3)) $$, 'QARVON_HAS_DEPENDENCIES', 'vínculo com lead bloqueia exclusão');

-- SALES
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.set_form_campaign_class((select f from fs), null) $$, 'QARVON_FORBIDDEN', 'SALES não classifica formulários');
select throws_ok($$ select public.delete_growth_simulation((select id from s1)) $$, 'QARVON_NOT_FOUND', 'SALES não exclui simulação alheia');
select is((select count(*)::int from public.growth_simulation_revisions), 0, 'SALES não vê revisões alheias');

-- outra organização
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.growth_simulation_revisions) + (select count(*)::int from public.growth_report_exports), 0, 'isolamento de revisões e exportações');
select * from finish();
rollback;
