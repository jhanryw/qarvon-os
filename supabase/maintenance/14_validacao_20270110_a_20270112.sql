-- SOMENTE LEITURA. Valida as migrations 20270110 (agendamento nativo), 20270111 (proteção do histórico) e 20270112 (aditivos no MRR).
-- Esperado: nenhuma linha com ok = false e a última linha com 'falhas: 0'.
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
  -- dependências de migrations anteriores
  union all select 40, 'dependência: ' || o, to_regclass('public.'||o) is not null from (values ('job_runs'),('appointments'),('leads'),('contracts'),('contract_services'),('client_services'),('public_form_versions'),('form_sessions'),('form_meta_events')) h(o)
  union all select 41, 'dependência: função ' || sig, to_regprocedure(sig) is not null from (values ('public.end_client_service(uuid,date,text)'),('public.change_client_service_amount(uuid,numeric,date,text)'),('public.current_profile_role()'),('public.current_profile_organization_id()')) h(sig)
)
select ok, item from checks
union all select null, '--- total: ' || count(*) || ' verificações; falhas: ' || count(*) filter (where not ok) from checks
order by ok nulls last, item;
