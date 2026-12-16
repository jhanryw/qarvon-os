-- Market Intelligence: isolamento, versionamento, importação idempotente e permissões.
begin;
select plan(12);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
grant select on all tables in schema public to authenticated;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

create temp table b as select public.save_growth_benchmark_full(null, '{"niche":"Nicho T","metric":"CPL","value":"20","value_low":"10","value_high":"30","is_midpoint":true,"conversion_type":"LEAD","metric_definition":"d","source_kind":"MARKET_RESEARCH","source":"teste","reference_date":"2026-12-01","confidence":"LOW","origin_class":"EXTERNAL_MARKET"}'::jsonb) id;
grant all on b to public;
select is((select value_high::int from public.growth_benchmarks where id = (select id from b)), 30, 'faixa gravada na criação');
select is((select count(*)::int from public.growth_benchmark_revisions), 0, 'criação não gera revisão');
select public.set_growth_benchmark_public((select id from b), true);
select public.save_growth_benchmark_full((select id from b), '{"niche":"Nicho T","metric":"CPL","value":"25","metric_definition":"d","source_kind":"MARKET_RESEARCH","source":"teste","reference_date":"2026-12-01","confidence":"LOW","origin_class":"EXTERNAL_MARKET"}'::jsonb);
select is((select version from public.growth_benchmarks where id = (select id from b)), 3, 'aprovação e edição geram uma versão cada');
select is((select (data->>'value')::numeric::int from public.growth_benchmark_revisions order by version desc limit 1), 20, 'versão anterior preservada');
select is((select public_approved from public.growth_benchmarks where id = (select id from b)), false, 'editar o valor revoga a aprovação pública');

create temp table imp (payload jsonb);
insert into imp values ('[{"niche":"Nicho Novo","niche_slug":"nicho-novo","category":"Teste","metric":"CPL","value":"15","metric_definition":"d","source_kind":"MARKET_RESEARCH","source":"s","reference_date":"2026-12-01","confidence":"LOW","origin_class":"EXTERNAL_MARKET"}]');
grant all on imp to public;
select is(public.import_growth_benchmarks_batch((select payload from imp))->>'created', '1', 'importa');
select is(public.import_growth_benchmarks_batch((select payload from imp))->>'unchanged', '1', 'reimportar não duplica');
select is(public.import_growth_benchmarks_batch(jsonb_set((select payload from imp), '{0,value}', '"18"'))->>'updated', '1', 'valor novo vira nova versão');
select throws_ok($$ select public.import_growth_benchmarks_batch('[{"niche":"X","metric":"CPL","value":"0","metric_definition":"d","source_kind":"MARKET_RESEARCH","source":"s","reference_date":"2026-12-01","confidence":"LOW"}]') $$, 'QARVON_INVALID_INPUT', 'CPL zero rejeitado');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.save_growth_benchmark_full(null, '{}'::jsonb) $$, 'QARVON_FORBIDDEN', 'SALES não edita referências');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.growth_benchmarks), 0, 'outra organização não vê referências');
select is((select count(*)::int from public.growth_benchmark_revisions), 0, 'nem revisões');
select * from finish();
rollback;
