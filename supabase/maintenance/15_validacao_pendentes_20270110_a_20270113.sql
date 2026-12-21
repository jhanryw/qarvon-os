-- SOMENTE LEITURA — SQL ÚNICO de validação estrutural (nada é alterado).
-- Cobre: agendamento nativo (20270110), proteção do histórico (20270111), aditivos (20270112), captação de leads (20270113100000),
-- sync manual da Meta (20270113110000) e, para Verba/Performance, as tabelas/grants/RPCs das migrations 20261214100400, 20261229 e 20261230.
-- Cada falha vem classificada (coluna categoria) e com a AÇÃO MÍNIMA — nunca "reaplique a migration inteira":
--   MIGRATION_AUSENTE  objeto não existe. Se TODOS os objetos da migration faltam → aplique a migration (veredito AUSENTE);
--                      se só alguns → veredito PARCIAL: extraia da migration apenas o bloco do objeto citado.
--   INCOMPATIVEL       existe, mas com definição/RLS/índice diferente do esperado → corrija só aquele objeto (create or replace / enable RLS).
--   PERMISSAO          existe e está correto, falta/sobra GRANT → rode só o grant/revoke indicado.
--   CACHE              (não é detectável por SQL) se TUDO aqui estiver ok e a tela ainda mostrar "migration ausente"/PGRST202/PGRST205 →
--                      rode `notify pgrst, 'reload schema';` (inofensivo) e reinicie o serviço do PostgREST se persistir.
-- Resultado: (1) veredito por migration; (2) só as linhas com problema; última linha 'falhas: 0' = tudo certo.
with
tbl(t) as (values ('booking_types'),('booking_type_exceptions'),('booking_session_links'),('public_bookings'),('public_booking_events')),
svc(sig) as (values ('public.get_booking_type_public(text)'),('public.get_booking_busy(uuid,timestamptz,timestamptz,uuid)'),
  ('public.issue_booking_session_link(text,text,text,timestamptz)'),('public.get_booking_session_context(text)'),
  ('public.create_public_booking(text,timestamptz,timestamptz,text,jsonb,text,jsonb,text)'),('public.set_booking_sync(uuid,text,text,text,text)'),
  ('public.get_booking_manage_context(text)'),('public.cancel_booking_by_manage_token(text,text)'),('public.reschedule_booking_by_manage_token(text,timestamptz,timestamptz)')),
checks as (
  select 1 n, 'tabela ' || t item, to_regclass('public.'||t) is not null ok from tbl
  union all select 2, 'RLS ativa em ' || t, coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.'||t)), false) from tbl
  union all select 3, 'authenticated SEM escrita direta em ' || t, not coalesce(has_table_privilege('authenticated', to_regclass('public.'||t), 'insert') or has_table_privilege('authenticated', to_regclass('public.'||t), 'update') or has_table_privilege('authenticated', to_regclass('public.'||t), 'delete'), false) from tbl
  union all select 4, 'anon SEM acesso a ' || t, not coalesce(has_table_privilege('anon', to_regclass('public.'||t), 'select'), false) from tbl
  union all select 5, 'função ' || sig || ' existe, SECURITY DEFINER', coalesce((select prosecdef from pg_proc where oid = to_regprocedure(sig)), false) from svc
  union all select 6, sig || ' só para service_role (nem anon nem authenticated)', to_regprocedure(sig) is not null and has_function_privilege('service_role', to_regprocedure(sig), 'execute')
      and not has_function_privilege('anon', to_regprocedure(sig), 'execute') and not has_function_privilege('authenticated', to_regprocedure(sig), 'execute') from svc
  union all select 7, 'upsert_booking_type só para authenticated', to_regprocedure('public.upsert_booking_type(uuid,jsonb,jsonb)') is not null
      and has_function_privilege('authenticated', to_regprocedure('public.upsert_booking_type(uuid,jsonb,jsonb)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.upsert_booking_type(uuid,jsonb,jsonb)'), 'execute')
  union all select 8, 'forms_scheduling_funnel existe', to_regprocedure('public.forms_scheduling_funnel(date,date,uuid,uuid,text)') is not null
  union all select 9, 'índice único global de slug', exists (select 1 from pg_indexes where schemaname='public' and indexname='booking_types_slug_key')
  union all select 10, 'gatilho appointments_sync_booking', exists (select 1 from pg_trigger where tgname='appointments_sync_booking' and not tgisinternal)
  union all select 11, 'unicidade de idempotência por tipo', exists (select 1 from pg_constraint where conname='public_bookings_idem_key')
  -- 20270110: rate limit compartilhado
  union all select 12, 'public_rate_limits com RLS e sem acesso direto', coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.public_rate_limits')), false) and not coalesce(has_table_privilege('authenticated', to_regclass('public.public_rate_limits'), 'select'), true)
  union all select 13, 'rate_limit_hit só service_role', to_regprocedure('public.rate_limit_hit(text,integer,integer)') is not null and has_function_privilege('service_role', to_regprocedure('public.rate_limit_hit(text,integer,integer)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.rate_limit_hit(text,integer,integer)'), 'execute')
  -- 20270111: proteção do histórico comercial
  union all select 20, 'lead_deletion_audit existe com RLS', coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.lead_deletion_audit')), false)
  union all select 21, 'policy de leitura em lead_deletion_audit', (select count(*) from pg_policies where schemaname='public' and tablename='lead_deletion_audit') >= 1
  union all select 22, 'authenticated SEM escrita em lead_deletion_audit', not coalesce(has_table_privilege('authenticated', to_regclass('public.lead_deletion_audit'), 'insert') or has_table_privilege('authenticated', to_regclass('public.lead_deletion_audit'), 'delete'), true)
  union all select 23, 'delete_lead_permanently: SECURITY DEFINER e executável por authenticated', coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.delete_lead_permanently(uuid,text)')), false) and has_function_privilege('authenticated', to_regprocedure('public.delete_lead_permanently(uuid,text)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.delete_lead_permanently(uuid,text)'), 'execute')
  union all select 24, 'get_lead_deletion_blockers existe', to_regprocedure('public.get_lead_deletion_blockers(uuid)') is not null
  union all select 25, 'authenticated SEM DELETE em ' || t, not coalesce(has_table_privilege('authenticated', to_regclass('public.'||t), 'delete'), true) from (values ('leads'),('lead_stage_history'),('lead_activities'),('lead_submissions'),('lead_attribution'),('deals'),('conversion_events')) h(t)
  union all select 26, 'anon SEM DELETE em ' || t, not coalesce(has_table_privilege('anon', to_regclass('public.'||t), 'delete'), true) from (values ('leads'),('lead_stage_history'),('deals'),('conversion_events')) h(t)
  union all select 27, 'service_role mantém DELETE em ' || t || ' (limpeza controlada)', coalesce(has_table_privilege('service_role', to_regclass('public.'||t), 'delete'), false) from (values ('leads'),('lead_stage_history'),('deals')) h(t)
  union all select 28, 'dono (postgres) mantém DELETE em leads (SQL Editor/limpeza de QA)', coalesce(has_table_privilege('postgres', to_regclass('public.leads'), 'delete'), false)
  -- 20270112: aditivos aplicados por vigência
  union all select 30, 'coluna contract_amendments.' || c, exists (select 1 from information_schema.columns where table_schema='public' and table_name='contract_amendments' and column_name=c) from (values ('monthly_delta'),('applied_at')) h(c)
  union all select 31, 'apply_one_amendment NÃO executável por authenticated/anon', to_regprocedure('public.apply_one_amendment(uuid)') is not null and not has_function_privilege('authenticated', to_regprocedure('public.apply_one_amendment(uuid)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.apply_one_amendment(uuid)'), 'execute')
  union all select 32, 'apply_due_contract_amendments executável por authenticated, não por anon', to_regprocedure('public.apply_due_contract_amendments()') is not null and has_function_privilege('authenticated', to_regprocedure('public.apply_due_contract_amendments()'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.apply_due_contract_amendments()'), 'execute')
  union all select 33, 'apply_due_contract_amendments_all só service_role', to_regprocedure('public.apply_due_contract_amendments_all()') is not null and has_function_privilege('service_role', to_regprocedure('public.apply_due_contract_amendments_all()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.apply_due_contract_amendments_all()'), 'execute')
  union all select 34, 'register_contract_amendment segue SECURITY DEFINER', coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.register_contract_amendment(uuid,text,date,text,uuid,numeric,date)')), false)
  union all select 35, 'organizations.timezone existe (fuso do job)', exists (select 1 from information_schema.columns where table_schema='public' and table_name='organizations' and column_name='timezone')
  -- 20270113100000: captação de leads separada da qualificação (corpo das funções)
  union all select 50, 'ingest_form_event captura sessão concluída (qualificada OU desqualificada)', coalesce((select prosrc like '%in (''qualified'',''disqualified'') and v_s.lead_id is null%' from pg_proc where oid = to_regprocedure('public.ingest_form_event(uuid,text,jsonb)')), false)
  union all select 51, 'ingest_form_event respeita config.crm.enabled', coalesce((select prosrc like '%''crm''->>''enabled''%' from pg_proc where oid = to_regprocedure('public.ingest_form_event(uuid,text,jsonb)')), false)
  union all select 52, '_link_form_session_to_lead grava e-mail e observação de qualificação', coalesce((select prosrc like '%''email''%' and prosrc like '%NÃO qualificado%' from pg_proc where oid = to_regprocedure('public._link_form_session_to_lead(uuid,uuid)')), false)
  union all select 53, 'ingest_form_event só service_role', to_regprocedure('public.ingest_form_event(uuid,text,jsonb)') is not null and has_function_privilege('service_role', to_regprocedure('public.ingest_form_event(uuid,text,jsonb)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.ingest_form_event(uuid,text,jsonb)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.ingest_form_event(uuid,text,jsonb)'), 'execute')
  -- 20270113110000: solicitação durável de sincronização manual
  union all select 55, 'ad_accounts.sync_requested_at existe', exists (select 1 from information_schema.columns where table_schema='public' and table_name='ad_accounts' and column_name='sync_requested_at')
  -- pré-requisitos de Forms/CAPI
  union all select 60, 'form_meta_events existe com RLS', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.form_meta_events')), false)
  union all select 61, 'sync_log: índice único de execução por conta', exists (select 1 from pg_indexes where schemaname='public' and indexname='sync_log_one_running_per_ad_account')
  -- Verba e Inteligência de performance (migrations 20261229100000 e 20261230100000 + RPCs de apoio)
  union all select 70, 'tabela ' || t, to_regclass('public.'||t) is not null from (values ('performance_settings'),('performance_profiles'),('performance_campaign_links'),('performance_reports'),('ad_budget_settings'),('ad_budget_api_snapshots'),('ad_budget_entries'),('ad_budget_events'),('growth_benchmarks'),('growth_niches')) v(t)
  union all select 71, 'RLS ativa em ' || t, coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.'||t)), false) from (values ('performance_settings'),('performance_profiles'),('performance_campaign_links'),('performance_reports'),('ad_budget_settings'),('ad_budget_api_snapshots'),('ad_budget_entries'),('ad_budget_events')) v(t)
  union all select 72, 'policy(ies) em ' || t, (select count(*) from pg_policies where schemaname='public' and tablename=t) >= 1 from (values ('performance_settings'),('performance_profiles'),('performance_campaign_links'),('performance_reports'),('ad_budget_settings'),('ad_budget_api_snapshots'),('ad_budget_entries'),('ad_budget_events')) v(t)
  union all select 73, 'authenticated pode SELECT em ' || t, coalesce(has_table_privilege('authenticated', to_regclass('public.'||t), 'select'), false) from (values ('performance_settings'),('performance_profiles'),('performance_campaign_links'),('performance_reports'),('ad_budget_settings'),('ad_budget_api_snapshots'),('ad_budget_entries'),('ad_budget_events')) v(t)
  union all select 74, 'authenticated pode ' || p || ' em ' || t, coalesce(has_table_privilege('authenticated', to_regclass('public.'||t), p), false) from (values ('performance_settings','insert'),('performance_settings','update'),('performance_profiles','insert'),('performance_profiles','update'),('performance_profiles','delete'),('performance_campaign_links','insert'),('performance_campaign_links','delete'),('performance_reports','insert'),('ad_budget_settings','insert'),('ad_budget_settings','update'),('ad_budget_entries','insert')) v(t,p)
  union all select 75, 'service_role (job) acessa ' || t, coalesce(has_table_privilege('service_role', to_regclass('public.'||t), 'select') and has_table_privilege('service_role', to_regclass('public.'||t), 'insert'), false) from (values ('performance_settings'),('performance_profiles'),('performance_campaign_links'),('performance_reports'),('ad_budget_settings'),('ad_budget_api_snapshots'),('ad_budget_entries'),('ad_budget_events')) v(t)
  union all select 76, 'anon SEM acesso a ' || t, not coalesce(has_table_privilege('anon', to_regclass('public.'||t), 'select'), false) from (values ('performance_reports'),('ad_budget_entries'),('ad_budget_events'),('ad_budget_api_snapshots')) v(t)
  union all select 77, 'record_meta_marketing_alerts_system só service_role', to_regprocedure('public.record_meta_marketing_alerts_system(uuid,uuid,jsonb,text[])') is not null and has_function_privilege('service_role', to_regprocedure('public.record_meta_marketing_alerts_system(uuid,uuid,jsonb,text[])'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.record_meta_marketing_alerts_system(uuid,uuid,jsonb,text[])'), 'execute')
  union all select 78, 'get_aggregated_metrics_for_entities executável por authenticated', to_regprocedure('public.get_aggregated_metrics_for_entities(uuid,text,uuid[],date,date)') is not null and has_function_privilege('authenticated', to_regprocedure('public.get_aggregated_metrics_for_entities(uuid,text,uuid[],date,date)'), 'execute')
  union all select 79, 'coluna ' || t || '.' || c || ' (usada pelo código)', exists (select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name=c) from (values ('ad_accounts','removed_at'),('ad_accounts','client_id'),('ad_accounts','last_synced_at'),('ad_sets','optimization_goal'),('ad_sets','destination_type'),('ad_sets','promoted_custom_event_type'),('ad_metrics_daily','conversations_started'),('ad_metrics_daily','conversion_value'),('ad_budget_api_snapshots','is_prepay'),('ad_budget_api_snapshots','spend_cap'),('ad_budget_api_snapshots','amount_spent'),('ad_budget_api_snapshots','amount_due'),('ad_budget_api_snapshots','account_status'),('ad_budget_entries','day_spend_at_entry'),('ad_budget_events','dedupe_key'),('performance_profiles','goal_cost'),('performance_profiles','goal_roas'),('performance_reports','revision')) v(t,c)
  union all select 80, 'dados de apoio: growth_benchmarks com linhas (sem referência de mercado a Inteligência só usa meta do cliente)', coalesce((select count(*) > 0 from public.growth_benchmarks), false)
  -- dependências de migrations anteriores
  union all select 40, 'dependência: ' || o, to_regclass('public.'||o) is not null from (values ('job_runs'),('appointments'),('leads'),('contracts'),('contract_services'),('client_services'),('public_form_versions'),('form_sessions'),('form_meta_events')) h(o)
  union all select 41, 'dependência: função ' || sig, to_regprocedure(sig) is not null from (values ('public.end_client_service(uuid,date,text)'),('public.change_client_service_amount(uuid,numeric,date,text)'),('public.current_profile_role()'),('public.current_profile_organization_id()')) h(sig)
),
meta(n, migration, categoria, acao) as (values
  (1,'20270110100000','MIGRATION_AUSENTE','extrair o CREATE TABLE do objeto da migration 20270110'),
  (2,'20270110100000','INCOMPATIVEL','alter table public.<tabela> enable row level security;'),
  (3,'20270110100000','PERMISSAO','revoke insert, update, delete on public.<tabela> from authenticated;'),
  (4,'20270110100000','PERMISSAO','revoke all on public.<tabela> from anon;'),
  (5,'20270110100000','MIGRATION_AUSENTE','função ausente ou sem SECURITY DEFINER: extrair apenas o create or replace function dela'),
  (6,'20270110100000','PERMISSAO','revoke execute on function <função> from anon, authenticated; grant execute ... to service_role;'),
  (7,'20270110100000','PERMISSAO','grant execute on function public.upsert_booking_type(uuid,jsonb,jsonb) to authenticated; revoke ... from anon;'),
  (8,'20270110100000','MIGRATION_AUSENTE','extrair a função forms_scheduling_funnel da migration 20270110'),
  (9,'20270110100000','INCOMPATIVEL','create unique index booking_types_slug_key (ver migration 20270110)'),
  (10,'20270110100000','MIGRATION_AUSENTE','extrair o trigger appointments_sync_booking da migration 20270110'),
  (11,'20270110100000','INCOMPATIVEL','extrair a constraint public_bookings_idem_key da migration 20270110'),
  (12,'20270110100000','INCOMPATIVEL','enable RLS e revoke all em public_rate_limits (ver migration)'),
  (13,'20270110100000','PERMISSAO','revoke execute ... from anon, authenticated; grant ... to service_role em rate_limit_hit'),
  (20,'20270111100000','MIGRATION_AUSENTE','aplicar a migration 20270111 (somente DEPOIS do deploy do código)'),
  (21,'20270111100000','INCOMPATIVEL','recriar a policy lead_deletion_audit_select (ver migration)'),
  (22,'20270111100000','PERMISSAO','revoke insert, update, delete on public.lead_deletion_audit from authenticated;'),
  (23,'20270111100000','PERMISSAO','grant execute on function public.delete_lead_permanently(uuid,text) to authenticated; função deve ser SECURITY DEFINER'),
  (24,'20270111100000','MIGRATION_AUSENTE','extrair get_lead_deletion_blockers da migration 20270111'),
  (25,'20270111100000','PERMISSAO','revoke delete on public.<tabela> from authenticated; (só depois do deploy)'),
  (26,'20270111100000','PERMISSAO','revoke delete on public.<tabela> from anon;'),
  (27,'20270111100000','PERMISSAO','grant delete on public.<tabela> to service_role; (limpeza controlada)'),
  (28,'20270111100000','PERMISSAO','grant delete on public.leads to postgres;'),
  (30,'20270112100000','MIGRATION_AUSENTE','extrair o alter table ... add column da migration 20270112'),
  (31,'20270112100000','PERMISSAO','revoke execute on function public.apply_one_amendment(uuid) from authenticated, anon;'),
  (32,'20270112100000','PERMISSAO','grant execute on function public.apply_due_contract_amendments() to authenticated; revoke ... from anon;'),
  (33,'20270112100000','PERMISSAO','grant execute ... apply_due_contract_amendments_all() to service_role; revoke de authenticated'),
  (34,'20270112100000','INCOMPATIVEL','recriar register_contract_amendment como SECURITY DEFINER (migration 20270112)'),
  (35,'20270112100000','MIGRATION_AUSENTE','organizations.timezone vem de migration anterior (20261208100000)'),
  (40,'dependências','MIGRATION_AUSENTE','aplicar a migration anterior que cria o objeto (ver 10_diagnostico_todas_migrations.sql)'),
  (41,'dependências','MIGRATION_AUSENTE','aplicar a migration anterior que cria a função'),
  (50,'20270113100000','INCOMPATIVEL','reaplicar SOMENTE o create or replace function ingest_form_event da migration 20270113100000'),
  (51,'20270113100000','INCOMPATIVEL','reaplicar SOMENTE o create or replace function ingest_form_event da migration 20270113100000'),
  (52,'20270113100000','INCOMPATIVEL','reaplicar SOMENTE o create or replace function _link_form_session_to_lead da migration 20270113100000'),
  (53,'20270113100000','PERMISSAO','revoke execute on function public.ingest_form_event(uuid,text,jsonb) from anon, authenticated; grant ... to service_role;'),
  (55,'20270113110000','MIGRATION_AUSENTE','alter table public.ad_accounts add column if not exists sync_requested_at timestamptz; notify pgrst, ''reload schema''; (ANTES do deploy)'),
  (60,'20270108100000','MIGRATION_AUSENTE','migration 20270108 (form_meta_events) — se só faltar RLS: alter table public.form_meta_events enable row level security;'),
  (61,'20261204101000','INCOMPATIVEL','recriar o índice único parcial sync_log_one_running_per_ad_account (migration 20261204101000)'),
  (70,'20261229100000/20261230100000','MIGRATION_AUSENTE','tabela ausente: aplicar a migration do objeto (performance=20261229, verba=20261230, benchmarks=20261225/20261228)'),
  (71,'20261229100000/20261230100000','INCOMPATIVEL','alter table public.<tabela> enable row level security;'),
  (72,'20261229100000/20261230100000','INCOMPATIVEL','recriar as policies da tabela (ver migration 20261229/20261230)'),
  (73,'20261229100000/20261230100000','PERMISSAO','grant select on public.<tabela> to authenticated;'),
  (74,'20261229100000/20261230100000','PERMISSAO','grant <privilégio> on public.<tabela> to authenticated; (ver bloco de grants da migration)'),
  (75,'20261229100000/20261230100000','PERMISSAO','grant all on public.<tabela> to service_role;'),
  (76,'20261229100000/20261230100000','PERMISSAO','revoke all on public.<tabela> from anon;'),
  (77,'20261214100400','PERMISSAO','grant execute ... record_meta_marketing_alerts_system(uuid,uuid,jsonb,text[]) to service_role; revoke de public, anon, authenticated'),
  (78,'20261211090000','PERMISSAO','grant execute on function public.get_aggregated_metrics_for_entities(uuid,text,uuid[],date,date) to authenticated;'),
  (79,'20261211110000/20261229/20261230','MIGRATION_AUSENTE','coluna ausente: extrair só o alter table ... add column da migration correspondente'),
  (80,'20261225100000/20270101100000','MIGRATION_AUSENTE','seed de benchmarks (20270101100000_growth_benchmark_seed) ainda não aplicado')
),
resumo as (
  select m.migration, count(*) total, count(*) filter (where not c.ok) falhas,
         case when count(*) filter (where not c.ok) = 0 then 'OK'
              when count(*) filter (where not c.ok) = count(*) then 'AUSENTE (aplicar a migration)'
              else 'PARCIAL (corrigir só os objetos listados abaixo)' end veredito
  from checks c join meta m using (n) group by m.migration
)
select 'veredito' tipo, migration || ' → ' || veredito || ' [' || falhas || '/' || total || ' falhas]' detalhe from resumo
union all
select 'problema', '[' || m.categoria || '] ' || c.item || '  ⇒ ' || m.acao from checks c join meta m using (n) where not c.ok
union all
select 'total', count(*) || ' verificações; falhas: ' || count(*) filter (where not ok) || '  (se 0 e a tela ainda falhar com PGRST202/205: notify pgrst, ''reload schema'';)' from checks
order by 1 desc, 2;
