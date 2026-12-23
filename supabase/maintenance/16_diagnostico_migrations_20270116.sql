-- SOMENTE LEITURA (um único SELECT; não retorna tokens nem dados de clientes). Rodar no SQL Editor do banco do OS.
-- Seções: 1 identidade do banco · 2 onde está o sync_log · 3 dependências das migrations 20270116* · 4 o que já foi aplicado.
with q(secao, item, situacao, origem) as (
  select '1 banco', 'banco conectado', current_database()::text, ''
  union all select '1 banco', 'host/porta do servidor', coalesce(host(inet_server_addr()), 'local') || ':' || coalesce(inet_server_port()::text, '-'), ''
  union all select '1 banco', 'linhas em ' || t, case when to_regclass('public.' || t) is null then 'TABELA AUSENTE'
      else (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', t), false, true, '')))[1]::text end, ''
    from unnest(array['organizations','ad_accounts','ad_metrics_daily','sync_log']) t
  union all select '1 banco', 'último ' || c || ' em ' || t,
      case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = c) then 'COLUNA/TABELA AUSENTE'
      else coalesce((xpath('/row/n/text()', query_to_xml(format('select max(%I) as n from public.%I', c, t), false, true, '')))[1]::text, 'nenhum') end, ''
    from (values ('ad_accounts','last_synced_at'), ('ad_metrics_daily','synced_at'), ('sync_log','started_at'), ('job_runs','started_at')) v(t, c)
  union all select '2 sync_log', n.nspname || '.' || c.relname, case c.relkind when 'r' then 'tabela' when 'p' then 'tabela particionada' when 'v' then 'view' else c.relkind::text end, ''
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r','p','v','m','f') and n.nspname not in ('pg_catalog','information_schema')
      and (c.relname ilike '%sync%log%' or c.relname ilike '%sync%run%' or c.relname ilike '%sync%hist%')
  union all select '2 sync_log', 'outra tabela com formato de histórico: ' || n.nspname || '.' || c.relname, 'conferir', ''
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r','p') and c.relname <> 'sync_log' and n.nspname not in ('pg_catalog','information_schema')
      and 4 = (select count(*) from pg_attribute a where a.attrelid = c.oid and not a.attisdropped and a.attname in ('ad_account_id','status','started_at','finished_at'))
  union all select '3 dependência', d.obj, case when (d.col is null and to_regclass('public.' || d.obj) is not null)
      or (d.col is not null and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = d.obj and column_name = d.col))
      then 'ok' else 'AUSENTE' end || coalesce(' (coluna ' || d.col || ')', ''), d.origem || ' -> usada por ' || d.uso
    from (values
      ('ad_accounts', null, '20261204100500', '100000'), ('ad_accounts', 'sync_requested_at', '20270113110000', '100000'),
      ('ad_accounts', 'last_synced_at', '20261204100500', '100000'), ('campaigns', null, '20261204100600', '100000'),
      ('ad_sets', null, '20261204100700', '100000'), ('ads', null, '20261204100800', '100000'), ('ad_metrics_daily', null, '20261204100900', '100000'),
      ('sync_log', null, '20261204101000', '100000'), ('sync_log', 'chunks_total', '20261204120000', '100000'),
      ('notifications', null, '20261231100000', '100100 e 100300'), ('notification_preferences', null, '20261231100000', '100100'),
      ('organizations', 'logo_url', '20261208100000', '100200'), ('form_sessions', 'crm_status', '20261222100000', '100100 e 100300'),
      ('form_sessions', 'forwarded_by', '20261223100000', '100100 e 100300'), ('public_bookings', 'reschedule_count', '20270110100000', '100100'),
      ('booking_types', null, '20270110100000', '100200'), ('leads', null, '20260904000200', '100300')
    ) d(obj, col, origem, uso)
  union all select '3 dependência', 'função ' || f, case when exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f) then 'ok' else 'AUSENTE' end, o
    from (values ('raise_qarvon_error', '20260904002000 -> 100200'), ('current_profile_organization_id', '20260903120300 -> 100000'), ('get_booking_manage_context', '20270110100000 -> 100200')) v(f, o)
  union all select '4 aplicado', o.item, case when o.existe then 'SIM' else 'não' end, o.mig
    from (values
      ('coluna sync_log.lease_token', exists (select 1 from information_schema.columns where table_schema='public' and table_name='sync_log' and column_name='lease_token'), '100000'),
      ('coluna ad_accounts.synced_until', exists (select 1 from information_schema.columns where table_schema='public' and table_name='ad_accounts' and column_name='synced_until'), '100000'),
      ('funções meta_sync_* (esperado 4)', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'meta\_sync\_%') = 4, '100000'),
      ('alguma função meta_sync_* solta', exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'meta\_sync\_%'), '100000 (resto parcial se as colunas acima forem "não")'),
      ('índice sync_log_one_open_per_account_kind', to_regclass('public.sync_log_one_open_per_account_kind') is not null, '100000'),
      ('tabela notification_outbox', to_regclass('public.notification_outbox') is not null, '100100'),
      ('coluna booking_types.public_host_name', exists (select 1 from information_schema.columns where table_schema='public' and table_name='booking_types' and column_name='public_host_name'), '100200'),
      ('gatilho leads_erase_notifications', exists (select 1 from pg_trigger where tgname='leads_erase_notifications'), '100300')
    ) o(item, existe, mig)
)
select * from q order by secao, item;
