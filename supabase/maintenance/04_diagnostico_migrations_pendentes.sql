-- Diagnóstico SOMENTE LEITURA (apenas SELECT): quais das 5 migrations
-- recentes já foram aplicadas neste banco, sem depender do histórico do
-- Supabase CLI. Cole no SQL Editor. "aplicada = true" → NÃO execute de novo
-- (as 3 primeiras não são idempotentes e falhariam com "already exists").
select * from (
  select 1 as ordem,
         '20261210090000_add_production_tasks_date_overlay_indexes' as migration,
         (select count(*) = 2 from pg_indexes
           where schemaname = 'public' and tablename = 'production_tasks'
             and indexname in ('production_tasks_organization_id_capture_date_idx',
                               'production_tasks_organization_id_production_deadline_idx')) as aplicada
  union all
  select 2, '20261211090000_create_get_aggregated_metrics_for_entities_rpc',
         exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'get_aggregated_metrics_for_entities')
  union all
  select 3, '20261211100000_create_report_templates',
         to_regclass('public.report_templates') is not null
  union all
  select 4, '20261211110000_add_ad_sets_messaging_classification',
         (select count(*) = 2 from information_schema.columns
           where table_schema = 'public' and table_name = 'ad_sets'
             and column_name in ('optimization_goal', 'destination_type'))
  union all
  select 5, '20261211120000_add_ad_sets_promoted_custom_event',
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'ad_sets'
                    and column_name = 'promoted_custom_event_type')
) t
order by ordem;

-- Opcional: histórico do CLI, se existir (pode estar desatualizado).
-- select version from supabase_migrations.schema_migrations
--  where version >= '20261210090000' order by version;
