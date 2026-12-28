-- Diagnóstico pós-migration 20270119100000_daily_reports_link_clicks. SOMENTE LEITURA (um único SELECT).
-- Não retorna dados de clientes. Qualquer linha "FALHA" aparece no topo.
with fn as (select to_regprocedure('public.meta_sync_commit(uuid,uuid,text,jsonb,jsonb,integer,integer,date,date,integer)') as oid),
cols(tabela, coluna, tipo) as (values
  ('ad_metrics_daily','link_clicks','int8'),
  ('client_daily_reports','id','uuid'), ('client_daily_reports','organization_id','uuid'), ('client_daily_reports','client_id','uuid'),
  ('client_daily_reports','report_date','date'), ('client_daily_reports','simulated','bool'), ('client_daily_reports','complete','bool'),
  ('client_daily_reports','push_body','text'), ('client_daily_reports','internal_text','text'), ('client_daily_reports','full_text','text'),
  ('client_daily_reports','generated_at','timestamptz'), ('client_daily_reports','notified_at','timestamptz')),
checks(grupo, item, ok) as (
  select '1 tabela', 'client_daily_reports', to_regclass('public.client_daily_reports') is not null
  union all
  select '2 coluna', c.tabela || '.' || c.coluna || ' ' || c.tipo,
    exists (select 1 from information_schema.columns i where i.table_schema = 'public' and i.table_name = c.tabela and i.column_name = c.coluna and i.udt_name = c.tipo) from cols c
  union all
  select '2 coluna', 'link_clicks aceita nulo e não tem padrão', exists (select 1 from information_schema.columns where table_schema = 'public'
    and table_name = 'ad_metrics_daily' and column_name = 'link_clicks' and is_nullable = 'YES' and column_default is null)
  union all
  select '3 constraint', x.descricao, exists (select 1 from pg_constraint k where k.conrelid = to_regclass('public.' || x.tabela)
    and k.contype = x.tipo::"char" and pg_get_constraintdef(k.oid) like x.trecho and k.convalidated)
    from (values
      ('ad_metrics_daily','link_clicks não negativo','c','%link_clicks >= 0%'),
      ('client_daily_reports','chave primária','p','%(id)%'),
      ('client_daily_reports','um relatório por cliente e dia','u','%(organization_id, client_id, report_date)%'),
      ('client_daily_reports','FK composta com clients (cascade)','f','%(client_id, organization_id) REFERENCES clients(id, organization_id) ON DELETE CASCADE%')
    ) x(tabela, descricao, tipo, trecho)
  union all
  select '4 função', 'meta_sync_commit grava link_clicks', coalesce((select pg_get_functiondef(oid) like '%link_clicks = excluded.link_clicks%' from fn), false)
  union all
  select '4 função', 'meta_sync_commit é security definer com search_path fixo',
    exists (select 1 from pg_proc p, fn where p.oid = fn.oid and p.prosecdef and p.proconfig::text like '%search_path=%')
  union all
  select '4 função', 'meta_sync_commit: service_role executa',
    coalesce((select has_function_privilege('service_role', oid, 'execute') from fn), false)
  union all
  select '4 função', 'meta_sync_commit fechada para ' || r, not coalesce((select has_function_privilege(r, oid, 'execute') from fn), true)
    from (values ('anon'), ('authenticated')) x(r)
  union all
  select '5 RLS', 'RLS ligada', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_daily_reports')), false)
  union all
  select '5 RLS', 'leitura só para ADMIN da própria organização', exists (select 1 from pg_policies where schemaname = 'public'
    and tablename = 'client_daily_reports' and policyname = 'client_daily_reports_admin_select' and cmd = 'SELECT'
    and qual like '%current_profile_organization_id%' and qual like '%ADMIN%')
  union all
  select '6 grant', 'anon sem acesso', not coalesce(has_table_privilege('anon', to_regclass('public.client_daily_reports'), 'select,insert,update,delete'), true)
  union all
  select '6 grant', 'authenticated só lê', coalesce(has_table_privilege('authenticated', to_regclass('public.client_daily_reports'), 'select')
    and not has_table_privilege('authenticated', to_regclass('public.client_daily_reports'), 'insert,update,delete'), false)
  union all
  select '6 grant', 'service_role escreve', coalesce(has_table_privilege('service_role', to_regclass('public.client_daily_reports'), 'insert'), false)
)
select grupo, item, case when ok then 'ok' else 'FALHA' end as situacao from checks
union all
select '7 resumo', count(*) filter (where not ok) || ' falha(s) em ' || count(*) || ' verificações', case when bool_and(ok) then 'ok' else 'FALHA' end from checks
order by situacao, grupo, item;
