-- SOMENTE LEITURA. Execute no SQL Editor do Supabase de produção.
-- Mostra, para cada migration esperada desde a última publicação (origin/main = 728d385), se já foi aplicada.
with expected(version, name) as (values
  ('20261219100000','financial_entry_corrections'),
  ('20261220100000','client_lifecycle'),
  ('20261221100000','cash_reconciliation'),
  ('20261222100000','public_forms'),
  ('20261223100000','form_manager'),
  ('20261224100000','forms_analytics'),
  ('20261225100000','growth_calculator'),
  ('20261226100000','growth_calculator_c2'),
  ('20261227100000','growth_public_calculator'))
select e.version, e.name, (m.version is not null) as applied
from expected e left join supabase_migrations.schema_migrations m on m.version = e.version
order by e.version;

-- Verificação por objeto (caso as migrations tenham sido aplicadas manualmente, sem registro):
select
  to_regclass('public.public_forms') is not null        as b1_public_forms,
  to_regclass('public.growth_benchmarks') is not null   as c1_growth_benchmarks,
  to_regclass('public.growth_simulation_revisions') is not null as c2_revisions,
  to_regclass('public.growth_public_config') is not null as c3_public_config,
  to_regclass('public.calc_sessions') is not null       as c3_calc_sessions;
-- Se a calculadora estiver aplicada, deve estar desativada até a validação:
-- select organization_id, enabled from public.growth_public_config;
