-- SOMENTE LEITURA. Valida a estrutura depois de 20270121100000_connect_core.sql. Não lê tokens nem dados de contato.
-- Uso: cole no SQL Editor e execute. Toda linha deve vir com ok = true.
with
t(name) as (values ('connect_companies'),('connect_connections'),('connect_connection_secrets'),('connect_numbers'),('connect_onboarding_sessions'),
  ('connect_webhook_events'),('connect_contacts'),('connect_consents'),('connect_suppressions'),('connect_contact_events'),('connect_templates'),
  ('connect_segments'),('connect_campaigns'),('connect_conversations'),('connect_notes'),('connect_messages'),('connect_campaign_recipients'),
  ('connect_automations'),('connect_automation_versions'),('connect_automation_runs'),('connect_api_keys'),('connect_outbound_endpoints'),
  ('connect_outbound_deliveries'),('connect_ai_settings'),('connect_ai_secrets'),('connect_ai_runs'),('connect_integrations'),('connect_sync_runs'),('connect_audit_log')),
secret(name) as (values ('connect_connection_secrets'),('connect_api_keys'),('connect_outbound_endpoints'),('connect_ai_secrets')),
f(sig) as (values ('connect_claim_messages(integer,integer)'),('connect_claim_webhooks(integer)'),('connect_claim_runs(integer)'),('connect_claim_deliveries(integer)'),
  ('connect_status_rank(text)'),('connect_apply_status(uuid,text,text,timestamptz,integer,text,jsonb)'),('connect_metrics(uuid,timestamptz,timestamptz)')),
c as (select cl.oid, cl.relname, cl.relrowsecurity from pg_class cl join pg_namespace n on n.oid = cl.relnamespace where n.nspname = 'public' and cl.relkind = 'r'),
checks(ordem, verificacao, esperado, obtido) as (
  select 1, '29 tabelas criadas', '29', (select count(*) from t join c on c.relname = t.name)::text
  union all select 2, 'tabelas sem RLS', '0', (select count(*) from t join c on c.relname = t.name where not c.relrowsecurity)::text
  union all select 3, 'anon com algum privilégio', '0', (select count(*) from t join c on c.relname = t.name where has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate'))::text
  union all select 4, 'authenticated com escrita', '0', (select count(*) from t join c on c.relname = t.name where has_table_privilege('authenticated', c.oid, 'insert,update,delete,truncate'))::text
  union all select 5, 'authenticated lendo segredos', '0', (select count(*) from secret s join c on c.relname = s.name where has_table_privilege('authenticated', c.oid, 'select'))::text
  union all select 6, 'tabelas legíveis sem policy', '0', (select count(*) from t join c on c.relname = t.name where has_table_privilege('authenticated', c.oid, 'select') and not exists (select 1 from pg_policy p where p.polrelid = c.oid))::text
  union all select 7, 'policies que não são de leitura', '0', (select count(*) from t join c on c.relname = t.name join pg_policy p on p.polrelid = c.oid where p.polcmd <> 'r')::text
  union all select 8, '7 funções criadas', '7', (select count(*) from f where to_regprocedure('public.' || f.sig) is not null)::text
  union all select 9, 'funções executáveis por anon/authenticated', '0', (select count(*) from f where to_regprocedure('public.' || f.sig) is not null and (has_function_privilege('anon', to_regprocedure('public.' || f.sig), 'execute') or has_function_privilege('authenticated', to_regprocedure('public.' || f.sig), 'execute')))::text
  union all select 10, 'exclusão de cliente/usuário não é bloqueada', '0', (select count(*) from pg_constraint k join c on c.oid = k.conrelid
      where c.relname like 'connect\_%' and k.contype = 'f' and k.confrelid in (to_regclass('public.clients'), to_regclass('public.profiles')) and k.confdeltype not in ('c','n'))::text
  union all select 11, 'padrões: envio desligado', 'false', (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = to_regclass('public.connect_companies') and a.attname = 'sending_enabled')
  union all select 12, 'padrões: modo de teste ligado', 'true', (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = to_regclass('public.connect_companies') and a.attname = 'test_mode')
  union all select 13, 'padrões: automação desligada', 'false', (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = to_regclass('public.connect_automations') and a.attname = 'active')
  union all select 14, 'padrões: campanha é rascunho', '''DRAFT''::text', (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = to_regclass('public.connect_campaigns') and a.attname = 'status')
  union all select 15, 'padrões: IA desligada', 'false', (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = to_regclass('public.connect_ai_settings') and a.attname = 'enabled')
)
select ordem, verificacao, esperado, obtido, coalesce(esperado = obtido, false) as ok from checks order by ordem;
