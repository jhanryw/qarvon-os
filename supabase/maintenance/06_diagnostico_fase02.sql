-- SOMENTE LEITURA. Estado real do banco para as migrations de 2026-12-10 a 14.
-- Cole no SQL Editor e execute; nada é alterado.
with t(ordem, item, ok) as (
  values
  (1, '20261210090000 índices de produção',
     (select count(*) = 2 from pg_indexes where schemaname = 'public' and indexname in
       ('production_tasks_organization_id_capture_date_idx','production_tasks_organization_id_production_deadline_idx'))),
  (2, '20261211090000 RPC de métricas agregadas',
     exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'get_aggregated_metrics_for_entities')),
  (3, '20261211100000 report_templates', to_regclass('public.report_templates') is not null),
  (4, '20261211110000 classificação de conjuntos',
     (select count(*) = 2 from information_schema.columns where table_schema = 'public'
       and table_name = 'ad_sets' and column_name in ('optimization_goal','destination_type'))),
  (5, '20261211120000 evento personalizado',
     exists (select 1 from information_schema.columns where table_schema = 'public'
       and table_name = 'ad_sets' and column_name = 'promoted_custom_event_type')),
  (6, '20261213100000 inativos e estorno',
     exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'profiles_select_self')
     and coalesce((select pg_get_functiondef(to_regprocedure('public.current_profile_organization_id()'))) ~* 'and\s+active', false)),
  (7, '20261214100000 papel PRODUCTION',
     exists (select 1 from pg_enum where enumtypid = 'public.user_role'::regtype and enumlabel = 'PRODUCTION')),
  (8, '20261214100100 permissões (função)', to_regprocedure('public.current_profile_role()') is not null),
  (9, '20261214100100 permissões (16 policies ADMIN)',
     (select count(*) = 16 from pg_policies where schemaname = 'public' and policyname = 'role_admin_only')),
  (10, '20261214100100 permissões (11 policies comerciais)',
     (select count(*) = 11 from pg_policies where schemaname = 'public' and policyname = 'role_commercial_only')),
  (11, '20261214100100 permissões (35 triggers de escrita)',
     (select count(*) = 35 from pg_trigger where tgname = 'enforce_role_write' and not tgisinternal)),
  (12, '20261214100100 acesso executivo',
     to_regclass('public.executive_access') is not null and to_regprocedure('public.has_executive_access()') is not null),
  (13, '20261214100200 renovação',
     exists (select 1 from pg_trigger where tgname = 'skip_duplicate_renewal_charge')),
  (14, '20261214100300 contas internas',
     exists (select 1 from information_schema.columns where table_schema = 'public'
       and table_name = 'clients' and column_name = 'is_internal')
     and to_regclass('public.client_classification_history') is not null),
  (15, '20261214100400 execuções e alertas',
     to_regclass('public.job_runs') is not null
     and to_regprocedure('public.record_meta_marketing_alerts_system(uuid,uuid,jsonb,text[])') is not null)
)
select ordem, item, ok as aplicada from t order by ordem;
