-- Diagnóstico pós-migration 20270118100000_intelligence_engine. SOMENTE LEITURA (um único SELECT).
-- Não retorna dados de clientes, tokens nem segredos. Qualquer linha "FALHA" aparece no topo.
with t(tabela) as (values ('notification_settings'), ('client_notification_settings'), ('notification_occurrences')),
cols(tabela, coluna, tipo) as (values
  ('notification_settings','organization_id','uuid'), ('notification_settings','config','jsonb'), ('notification_settings','updated_at','timestamptz'),
  ('client_notification_settings','client_id','uuid'), ('client_notification_settings','organization_id','uuid'), ('client_notification_settings','config','jsonb'), ('client_notification_settings','updated_at','timestamptz'),
  ('notification_occurrences','id','uuid'), ('notification_occurrences','organization_id','uuid'), ('notification_occurrences','client_id','uuid'),
  ('notification_occurrences','type','text'), ('notification_occurrences','subject','text'), ('notification_occurrences','stage','text'),
  ('notification_occurrences','severity','text'), ('notification_occurrences','title','text'), ('notification_occurrences','body','text'),
  ('notification_occurrences','simulated','bool'), ('notification_occurrences','first_detected_at','timestamptz'), ('notification_occurrences','last_detected_at','timestamptz'),
  ('notification_occurrences','resolved_at','timestamptz'), ('notification_occurrences','notified_at','timestamptz'), ('notification_occurrences','last_notified_on','date'),
  ('notifications','public_title','text'), ('notifications','occurrence_id','uuid')),
checks(grupo, item, ok) as (
  select '1 tabela', tabela, to_regclass('public.' || tabela) is not null from t
  union all
  select '2 coluna', c.tabela || '.' || c.coluna || ' ' || c.tipo,
    exists (select 1 from information_schema.columns i where i.table_schema = 'public' and i.table_name = c.tabela and i.column_name = c.coluna and i.udt_name = c.tipo) from cols c
  union all
  select '3 índice', x.i, to_regclass('public.' || x.i) is not null
    from (values ('notification_occurrences_one_open'), ('notification_occurrences_history_idx')) x(i)
  union all
  select '3 índice', 'one_open é único e só para abertas', exists (select 1 from pg_indexes where schemaname = 'public'
    and indexname = 'notification_occurrences_one_open' and indexdef like 'CREATE UNIQUE INDEX%' and indexdef like '%resolved_at IS NULL%')
  union all
  select '4 constraint', x.tabela || ': ' || x.descricao,
    exists (select 1 from pg_constraint k where k.conrelid = to_regclass('public.' || x.tabela) and k.contype = x.tipo::"char"
      and pg_get_constraintdef(k.oid) like x.trecho)
    from (values
      ('notification_settings','chave primária','p','%(organization_id)%'),
      ('client_notification_settings','chave primária','p','%(client_id)%'),
      ('client_notification_settings','FK composta com clients (cascade)','f','%(client_id, organization_id) REFERENCES clients(id, organization_id) ON DELETE CASCADE%'),
      ('notification_occurrences','chave primária','p','%(id)%'),
      ('notification_occurrences','FK composta com clients (cascade)','f','%(client_id, organization_id) REFERENCES clients(id, organization_id) ON DELETE CASCADE%'),
      ('notification_occurrences','check de severidade','c','%severity%'),
      ('notifications','FK occurrence_id (set null)','f','%(occurrence_id) REFERENCES notification_occurrences(id) ON DELETE SET NULL%'),
      ('notification_outbox','kind aceita LEAD_ADDED','c','%LEAD_ADDED%')
    ) x(tabela, descricao, tipo, trecho)
  union all
  select '5 função', '_notify_new_lead é security definer com search_path fixo', exists (select 1 from pg_proc p
    where p.oid = to_regprocedure('public._notify_new_lead()') and p.prosecdef and p.proconfig::text like '%search_path=%')
  union all
  select '5 função', '_notify_new_lead sem EXECUTE para ' || r, not coalesce(has_function_privilege(r, to_regprocedure('public._notify_new_lead()'), 'execute'), true)
    from (values ('anon'), ('authenticated'), ('service_role')) x(r)
  union all
  select '6 trigger', 'leads_notify_new (ativo, adiado até o commit)', exists (select 1 from pg_trigger
    where tgname = 'leads_notify_new' and tgrelid = 'public.leads'::regclass and tgenabled <> 'D' and tgdeferrable and tginitdeferred)
  union all
  select '6 trigger', x.nome || ' (da 20270116*, continua ativo)', exists (select 1 from pg_trigger where tgname = x.nome and tgenabled <> 'D')
    from (values ('form_sessions_notify_lead'), ('public_bookings_notify'), ('leads_erase_notifications'), ('notifications_guard_deleted_lead')) x(nome)
  union all
  select '7 RLS', t.tabela || ' com RLS ligada', coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.' || t.tabela)), false) from t
  union all
  select '7 RLS', x.tabela || ': política ' || x.politica || ' (' || x.cmd || ', ADMIN da própria organização)',
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = x.tabela and p.policyname = x.politica and p.cmd = x.cmd
      and p.qual like '%current_profile_organization_id%' and p.qual like '%ADMIN%')
    from (values ('notification_settings','notification_settings_admin','ALL'),
      ('client_notification_settings','client_notification_settings_admin','ALL'),
      ('notification_occurrences','notification_occurrences_admin_select','SELECT')) x(tabela, politica, cmd)
  union all
  select '8 grant', t.tabela || ': anon sem acesso', not coalesce(has_table_privilege('anon', to_regclass('public.' || t.tabela), 'select,insert,update,delete'), true) from t
  union all
  select '8 grant', 'ocorrências: authenticated só lê', coalesce(has_table_privilege('authenticated', to_regclass('public.notification_occurrences'), 'select')
    and not has_table_privilege('authenticated', to_regclass('public.notification_occurrences'), 'insert,update,delete'), false)
  union all
  select '8 grant', t.tabela || ': service_role escreve', coalesce(has_table_privilege('service_role', to_regclass('public.' || t.tabela), 'insert'), false) from t
)
select grupo, item, case when ok then 'ok' else 'FALHA' end as situacao from checks
union all
select '9 resumo', count(*) filter (where not ok) || ' falha(s) em ' || count(*) || ' verificações', case when bool_and(ok) then 'ok' else 'FALHA' end from checks
order by situacao, grupo, item;
