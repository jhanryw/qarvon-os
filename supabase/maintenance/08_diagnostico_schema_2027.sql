-- DIAGNÓSTICO SOMENTE LEITURA (apenas SELECT). Cole inteiro no SQL Editor.
-- Verifica, por objeto real do banco (sem depender do histórico do CLI), quais
-- migrations de 20261213 a 20270101 estão aplicadas. Não expõe dados de negócio.
-- aplicada = false  =>  migration pendente: execute o arquivo correspondente
-- de supabase/migrations/ NA ORDEM da coluna "ordem", parando no 1º erro.
with chk(ordem, migration, aplicada, afeta) as (values
 (1,'20261213100000_block_inactive_users_and_fix_payment_registration', to_regproc('public.register_receivable_payment') is not null and to_regproc('public.cancel_appointment') is not null,'pagamentos, usuários inativos'),
 (2,'20261214100100_role_permissions', to_regclass('public.executive_access') is not null,'papéis, cockpit'),
 (3,'20261214100300_internal_clients', exists(select 1 from information_schema.columns where table_schema='public' and table_name='clients' and column_name='is_internal'),'clientes internos'),
 (4,'20261214100400_job_runs_and_system_alerts', to_regclass('public.job_runs') is not null,'jobs, diagnóstico'),
 (5,'20261215100000_executive_cockpit', to_regclass('public.executive_goals') is not null,'cockpit'),
 (6,'20261216100100_financial_entries', to_regclass('public.financial_transfers') is not null,'financeiro lançamentos'),
 (7,'20261217100000_client_ltv_and_recurrence_edit', to_regclass('public.client_ltv_records') is not null,'LTV'),
 (8,'20261218100000_recurrence_series_imports_checklist', to_regclass('public.finance_checklist_confirmations') is not null,'importação de gastos, virada 2027'),
 (9,'20261219100000_financial_entry_corrections', to_regclass('public.financial_entry_audit') is not null,'correções financeiras'),
 (10,'20261220100000_client_lifecycle', to_regclass('public.client_lifecycle_events') is not null
     and exists(select 1 from information_schema.columns where table_schema='public' and table_name='clients' and column_name='archived_at'),'LISTAGEM DE CLIENTES (filtra archived_at) / visão geral'),
 (11,'20261221100000_cash_reconciliation', to_regclass('public.account_reconciliations') is not null,'conferência de caixa'),
 (12,'20261222100000_public_forms', to_regproc('public.get_published_form') is not null,'Forms público'),
 (13,'20261223100000_form_manager', to_regproc('public.create_public_form') is not null,'Forms gerenciador'),
 (14,'20261224100000_forms_analytics', to_regproc('public.forms_acquisition') is not null,'Forms analytics'),
 (15,'20261225100000_growth_calculator', to_regclass('public.growth_benchmarks') is not null,'calculadora'),
 (16,'20261226100000_growth_calculator_c2', exists(select 1 from information_schema.columns where table_schema='public' and table_name='public_forms' and column_name='campaign_class'),'calculadora/forms'),
 (17,'20261227100000_growth_public_calculator', to_regproc('public.calc_analytics') is not null,'calculadora pública'),
 (18,'20261228100000_market_intelligence', to_regclass('public.growth_benchmark_revisions') is not null,'referências'),
 (19,'20261229100000_performance_monitor', to_regclass('public.performance_settings') is not null,'INTELIGÊNCIA DE PERFORMANCE'),
 (20,'20261230100000_ad_account_budget', to_regclass('public.ad_budget_settings') is not null,'VERBA DA CONTA DE ANÚNCIOS'),
 (21,'20261231100000_notifications_push', to_regclass('public.notifications') is not null and to_regclass('public.push_subscriptions') is not null,'NOTIFICAÇÕES (página mobile)'),
 (22,'20270101100000_growth_benchmark_seed', exists(select 1 from information_schema.columns where table_schema='public' and table_name='growth_benchmarks' and column_name='suggested_target'),'benchmarks iniciais')
)
select ordem, migration, aplicada, afeta from chk order by ordem;

-- RLS ligado nas tabelas de negócio (esperado: rls_ativo = true em todas)
select c.relname as tabela, c.relrowsecurity as rls_ativo
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and not c.relrowsecurity
order by 1;
