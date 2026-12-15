begin;
select plan(16);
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
grant all on all tables in schema public to authenticated; revoke insert, update, delete on public.growth_benchmarks, public.growth_simulations from authenticated;

set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table bm as select public.upsert_growth_benchmark(null, '{"niche":"FICTICIO","metric":"CPL","value":"25.50","metric_definition":"CPL fictício de teste","source_kind":"MANUAL_ASSUMPTION","source":"teste","reference_date":"2026-12-01","confidence":"LOW","is_demo":true}'::jsonb) id;
grant all on bm to public;
select ok((select id from bm) is not null, 'ADMIN cadastra benchmark (marcado como demonstrativo)');
select throws_ok($$ select public.upsert_growth_benchmark(null, '{"niche":"X","metric":"CLOSE_RATE","value":"1.5","metric_definition":"d","source_kind":"MANUAL_ASSUMPTION","source":"s","reference_date":"2026-12-01","confidence":"LOW"}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'taxa > 1 rejeitada');
select throws_ok($$ select public.upsert_growth_benchmark(null, '{"niche":"X","metric":"CPL","value":"0","metric_definition":"d","source_kind":"MANUAL_ASSUMPTION","source":"s","reference_date":"2026-12-01","confidence":"LOW"}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'CPL zero rejeitado');
select throws_ok($$ select public.upsert_growth_benchmark(null, '{"niche":"X","metric":"CPL","value":"5","metric_definition":"d","source_kind":"MANUAL_ASSUMPTION","reference_date":"2026-12-01","confidence":"LOW"}'::jsonb) $$, 'QARVON_INVALID_INPUT', 'fonte obrigatória');

-- simulação do ADMIN, com snapshot
create temp table sim_a as select public.save_growth_simulation(null, 'Sim ADMIN', '40000000-0000-4000-8000-000000000001', 'FICTICIO', null, 'INVESTMENT', 'growth-1.0.0', '{"BASE":{"cpl":25.5}}', '{"BASE":{"sales":14}}', array[(select id from bm)], 'CLIENT_DEMAND', null, null) id;
grant all on sim_a to public;
select is((select benchmark_snapshot->0->>'value' from public.growth_simulations where id = (select id from sim_a)), '25.5000', 'snapshot copia o benchmark usado');
select public.upsert_growth_benchmark((select id from bm), '{"niche":"FICTICIO","metric":"CPL","value":"99","metric_definition":"CPL fictício de teste","source_kind":"MANUAL_ASSUMPTION","source":"teste","reference_date":"2026-12-01","confidence":"LOW","is_demo":true}'::jsonb);
select public.archive_growth_benchmark((select id from bm), true);
select is((select benchmark_snapshot->0->>'value' from public.growth_simulations where id = (select id from sim_a)), '25.5000', 'editar/arquivar benchmark não altera simulação antiga');

select public.save_growth_simulation((select id from sim_a), 'Sim ADMIN v2', '40000000-0000-4000-8000-000000000001', 'FICTICIO', null, 'INVESTMENT', 'growth-1.0.0', '{}', '{}', array[(select id from bm)], 'CLIENT_DEMAND', null, null);
select is((select benchmark_snapshot->0->>'value' from public.growth_simulations where id = (select id from sim_a)), '25.5000', 'salvar de novo preserva o valor original do snapshot');

-- SALES
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.upsert_growth_benchmark(null, '{}'::jsonb) $$, 'QARVON_FORBIDDEN', 'SALES não administra benchmarks');
select is((select count(*)::int from public.growth_benchmarks), 1, 'SALES lê a biblioteca');
select is((select count(*)::int from public.growth_simulations), 0, 'SALES não vê simulação de outro usuário');
create temp table sim_s as select public.save_growth_simulation(null, 'Sim SALES', null, 'FICTICIO', null, 'TARGET', 'growth-1.0.0', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) id;
grant all on sim_s to public;
select throws_ok($$ select public.duplicate_growth_simulation((select id from sim_a)) $$, 'QARVON_NOT_FOUND', 'SALES não duplica simulação alheia');
create temp table sim_d as select public.duplicate_growth_simulation((select id from sim_s)) id;
grant all on sim_d to public;
select is((select duplicated_from from public.growth_simulations where id = (select id from sim_d)), (select id from sim_s), 'duplicação registra a origem');
select throws_ok($$ insert into public.growth_simulations (organization_id, name, created_by, mode, engine_version, scenarios, results) values ('00000000-0000-0000-0000-000000000001','x','00000000-0000-0000-0000-0000000000a3','TARGET','v','{}','{}') $$, '42501', 'escrita direta negada (só RPC)');

-- PRODUCTION
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select throws_ok($$ select public.save_growth_simulation(null, 'x', null, null, null, 'TARGET', 'v', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) $$, 'QARVON_FORBIDDEN', 'PRODUCTION sem acesso');

-- outra organização
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.growth_simulations) + (select count(*)::int from public.growth_benchmarks), 0, 'isolamento entre organizações');
select throws_ok($$ select public.save_growth_simulation(null, 'x', '40000000-0000-4000-8000-000000000001', null, null, 'TARGET', 'v', '{}', '{}', '{}', 'CLIENT_DEMAND', null, null) $$, 'QARVON_NOT_FOUND', 'não vincula lead de outra organização');
select * from finish();
rollback;
