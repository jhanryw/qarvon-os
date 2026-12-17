-- Diagnóstico (SELECT) + 1 comando seguro de recarga de cache.
-- Contexto: as 22 migrations existem, mas telas dizem "migration ausente".
-- Causas prováveis: cache de schema do PostgREST desatualizado, ou falta de GRANT.
-- 1) Privilégios do papel authenticated nas tabelas novas (esperado: select=true)
select t as tabela,
       has_table_privilege('authenticated', 'public.'||t, 'select') as select_ok
from unnest(array['performance_reports','performance_settings','ad_budget_settings','ad_budget_events',
 'notifications','push_subscriptions','budget_periods','clients','executive_goals']) t
where to_regclass('public.'||t) is not null;
-- tabelas esperadas que NÃO existem:
select t as tabela_ausente from unnest(array['performance_reports','ad_budget_events','budget_periods','notifications']) t
where to_regclass('public.'||t) is null;
-- 2) Recarga do cache do PostgREST (inofensivo). Descomente e rode separadamente:
-- notify pgrst, 'reload schema';
