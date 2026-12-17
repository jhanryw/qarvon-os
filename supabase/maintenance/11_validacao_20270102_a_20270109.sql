-- SOMENTE LEITURA. Valida as migrations 20270102..20270109 e as dependências usadas pelo código.
-- Resultado: uma linha por verificação; "ok = false" aparece primeiro. Esperado: nenhuma linha false.
with
col(t, c) as (values ('service_types','description'),('service_types','default_price'),('service_types','billing_type'),
  ('production_task_recordings','appointment_id'),('production_task_recordings','production_task_id'),('production_task_recordings','organization_id'),
  ('client_service_events','client_service_id'),('client_service_events','related_service_id'),('client_service_events','action'),('client_service_events','old_amount'),('client_service_events','new_amount'),('client_service_events','effective_on'),
  ('contract_amendments','contract_id'),('contract_amendments','number'),('contract_amendments','kind'),('contract_amendments','old_value'),('contract_amendments','new_value'),('contract_amendments','description'),
  ('form_meta_events','event_id'),('form_meta_events','milestone'),('form_meta_events','status'),('form_meta_events','attempts'),
  ('cockpit_indicator_snapshots','snapshot_date'),('cockpit_indicator_snapshots','period_key'),('cockpit_indicator_snapshots','indicator_key'),('cockpit_indicator_snapshots','value'),('cockpit_indicator_snapshots','status'),
  ('external_kpi_snapshots','snapshot_id'),('external_kpi_snapshots','metrics'),('external_kpi_sync_state','last_success_at'),
  ('deals','client_id'),('contract_services','client_service_id'),('form_sessions','attribution_last'),('public_form_versions','config'),('meta_integrations','pixel_id'),('meta_integrations','conversion_value_mode')),
rls(t) as (values ('external_kpi_snapshots'),('external_kpi_sync_state'),('production_task_recordings'),('client_service_events'),('contract_amendments'),('form_meta_events'),('cockpit_indicator_snapshots')),
fn(sig) as (values ('public.end_client_service(uuid,date,text)'),('public.change_client_service_amount(uuid,numeric,date,text)'),
  ('public.register_contract_amendment(uuid,text,date,text,uuid,numeric,date)'),('public.has_executive_access()'),
  ('public.current_profile_organization_id()'),('public.current_profile_role()'),('public.get_meta_access_token(uuid,text)')),
checks as (
  select 1 as n, 'coluna ' || t || '.' || c as item,
    exists (select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name=c) as ok from col
  union all select 2, 'RLS ativa em ' || t, coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.'||t)), false) from rls
  union all select 3, 'policy em ' || t || ' (>=1)', (select count(*) from pg_policies where schemaname='public' and tablename=t) >= 1 from rls
  union all select 4, 'função ' || sig, to_regprocedure(sig) is not null from fn
  union all select 5, 'enum FIRST_PAYMENT em meta_conversion_value_mode',
    exists (select 1 from pg_enum e join pg_type ty on ty.oid=e.enumtypid where ty.typname='meta_conversion_value_mode' and e.enumlabel='FIRST_PAYMENT')
  union all select 6, 'register_contract_amendment é SECURITY DEFINER',
    coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.register_contract_amendment(uuid,text,date,text,uuid,numeric,date)')), false)
  union all select 7, 'end/change_client_service são SECURITY INVOKER (RLS vale)',
    coalesce((select not bool_or(prosecdef) from pg_proc where proname in ('end_client_service','change_client_service_amount')), false)
  union all select 8, 'authenticated SELECT em ' || t, coalesce(has_table_privilege('authenticated', to_regclass('public.'||t), 'select'), false) from rls
  union all select 9, 'authenticated INSERT em client_service_events', coalesce(has_table_privilege('authenticated', to_regclass('public.client_service_events'), 'insert'), false)
  union all select 10, 'authenticated SEM INSERT direto em contract_amendments', not coalesce(has_table_privilege('authenticated', to_regclass('public.contract_amendments'), 'insert'), false)
  union all select 11, 'authenticated SEM INSERT direto em external_kpi_snapshots', not coalesce(has_table_privilege('authenticated', to_regclass('public.external_kpi_snapshots'), 'insert'), false)
  union all select 12, 'authenticated INSERT/UPDATE em cockpit_indicator_snapshots',
    coalesce(has_table_privilege('authenticated', to_regclass('public.cockpit_indicator_snapshots'), 'insert') and has_table_privilege('authenticated', to_regclass('public.cockpit_indicator_snapshots'), 'update'), false)
  union all select 13, 'service_role ALL em ' || t, coalesce(has_table_privilege('service_role', to_regclass('public.'||t), 'insert'), false) from rls
  union all select 14, 'anon sem acesso a ' || t, not coalesce(has_table_privilege('anon', to_regclass('public.'||t), 'select'), false) from rls
  union all select 15, 'authenticated EXECUTE em ' || sig, coalesce(has_function_privilege('authenticated', to_regprocedure(sig), 'execute'), false) from fn where sig like '%client_service%' or sig like '%contract_amendment%'
  union all select 16, 'unique (organization_id,event_id) em form_meta_events',
    exists (select 1 from pg_constraint where conrelid = to_regclass('public.form_meta_events') and contype='u')
  union all select 17, 'unique snapshot diário em cockpit_indicator_snapshots',
    exists (select 1 from pg_constraint where conrelid = to_regclass('public.cockpit_indicator_snapshots') and contype='u')
  union all select 18, 'FKs compostas (org) em contract_amendments e production_task_recordings',
    (select count(*) from pg_constraint where contype='f' and conrelid in (to_regclass('public.contract_amendments'), to_regclass('public.production_task_recordings'))) >= 2
)
select ok, item from checks
union all select null, '--- total: ' || count(*) || ' verificações; falhas: ' || count(*) filter (where not ok) from checks
order by ok nulls last, item;
