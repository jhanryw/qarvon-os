-- Diagnóstico de limpeza de dados operacionais — SOMENTE LEITURA.
-- Nenhum DELETE/UPDATE neste arquivo. Mostra, para a organização
-- informada abaixo, quantos registros cada tabela operacional tem
-- (serão removidos por 02_limpeza.sql) e confirma o estado das tabelas
-- preservadas, para conferência antes de qualquer remoção real.
--
-- USO: cole este script inteiro no SQL Editor do Supabase Studio. Ele
-- é dividido em 3 BLOCOS (cada um termina com ";"); o SQL Editor mostra
-- o resultado do ÚLTIMO comando executado quando vários são colados
-- juntos — para ver o resultado de CADA bloco, selecione o texto de um
-- bloco por vez (do "with org as (" até o ";" dele) e rode só a
-- seleção (Cmd/Ctrl+Enter), ou rode um bloco, anote o resultado, limpe
-- e cole o próximo.
--
-- Organização alvo definida abaixo, em um único lugar fácil de
-- conferir antes de rodar. Troque o UUID aqui se for usar este script
-- para outra organização.
--
-- Auditoria do schema (todas as tabelas efetivamente criadas em
-- supabase/migrations/*.sql, nenhum nome presumido) feita em
-- 2026-12-05 — ver docs/DECISIONS.md #70 para a classificação completa
-- removido/preservado de cada tabela e o porquê.

-- ==== BLOCO 1/3 — organização alvo ====
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select 'Organização alvo:' as info, o.id, o.name, o.timezone
from public.organizations o
join org on o.id = org.id;

-- ---------------------------------------------------------------------
-- ==== BLOCO 2/3 — tabelas OPERACIONAIS (serão removidas por
-- 02_limpeza.sql, nesta mesma organização). Ordem aqui é só de
-- leitura — não é a ordem de remoção (essa está em 02_limpeza.sql, que
-- respeita as dependências).
-- ---------------------------------------------------------------------
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select 'OPERACIONAL' as tipo, 'clients' as tabela, count(*) from public.clients, org where organization_id = org.id
union all select 'OPERACIONAL', 'client_internal_owners', count(*) from public.client_internal_owners, org where organization_id = org.id
union all select 'OPERACIONAL', 'client_services', count(*) from public.client_services, org where organization_id = org.id
union all select 'OPERACIONAL', 'client_alignment_meetings', count(*) from public.client_alignment_meetings, org where organization_id = org.id
union all select 'OPERACIONAL', 'leads', count(*) from public.leads, org where organization_id = org.id
union all select 'OPERACIONAL', 'lead_stage_history', count(*) from public.lead_stage_history, org where organization_id = org.id
union all select 'OPERACIONAL', 'lead_activities', count(*) from public.lead_activities, org where organization_id = org.id
union all select 'OPERACIONAL', 'lead_submissions', count(*) from public.lead_submissions, org where organization_id = org.id
union all select 'OPERACIONAL', 'lead_attribution', count(*) from public.lead_attribution, org where organization_id = org.id
union all select 'OPERACIONAL', 'lead_form_events', count(*) from public.lead_form_events, org where organization_id = org.id
union all select 'OPERACIONAL', 'deals', count(*) from public.deals, org where organization_id = org.id
union all select 'OPERACIONAL', 'conversion_events', count(*) from public.conversion_events, org where organization_id = org.id
union all select 'OPERACIONAL', 'proposals', count(*) from public.proposals, org where organization_id = org.id
union all select 'OPERACIONAL', 'proposal_items', count(*) from public.proposal_items, org where organization_id = org.id
union all select 'OPERACIONAL', 'contracts', count(*) from public.contracts, org where organization_id = org.id
union all select 'OPERACIONAL', 'contract_versions', count(*) from public.contract_versions, org where organization_id = org.id
union all select 'OPERACIONAL', 'contract_status_history', count(*) from public.contract_status_history, org where organization_id = org.id
union all select 'OPERACIONAL', 'contract_services', count(*) from public.contract_services, org where organization_id = org.id
union all select 'OPERACIONAL', 'receivables', count(*) from public.receivables, org where organization_id = org.id
union all select 'OPERACIONAL', 'receivable_payments', count(*) from public.receivable_payments, org where organization_id = org.id
union all select 'OPERACIONAL', 'receivable_category_splits', count(*) from public.receivable_category_splits, org where organization_id = org.id
union all select 'OPERACIONAL', 'payables', count(*) from public.payables, org where organization_id = org.id
union all select 'OPERACIONAL', 'payable_payments', count(*) from public.payable_payments, org where organization_id = org.id
union all select 'OPERACIONAL', 'recurring_expense_templates', count(*) from public.recurring_expense_templates, org where organization_id = org.id
union all select 'OPERACIONAL', 'production_tasks', count(*) from public.production_tasks, org where organization_id = org.id
union all select 'OPERACIONAL', 'production_task_comments', count(*) from public.production_task_comments, org where organization_id = org.id
union all select 'OPERACIONAL', 'production_task_stage_history', count(*) from public.production_task_stage_history, org where organization_id = org.id
union all select 'OPERACIONAL', 'appointments', count(*) from public.appointments, org where organization_id = org.id
union all select 'OPERACIONAL', 'appointment_attendees', count(*) from public.appointment_attendees, org where organization_id = org.id
union all select 'OPERACIONAL', 'appointment_action_tokens', count(*) from public.appointment_action_tokens, org where organization_id = org.id
union all select 'OPERACIONAL', 'public_booking_links', count(*) from public.public_booking_links, org where organization_id = org.id
union all select 'OPERACIONAL', 'campaigns', count(*) from public.campaigns, org where organization_id = org.id
union all select 'OPERACIONAL', 'ad_sets', count(*) from public.ad_sets, org where organization_id = org.id
union all select 'OPERACIONAL', 'ads', count(*) from public.ads, org where organization_id = org.id
union all select 'OPERACIONAL', 'ad_metrics_daily', count(*) from public.ad_metrics_daily, org where organization_id = org.id
union all select 'OPERACIONAL', 'budget_periods', count(*) from public.budget_periods, org where organization_id = org.id
union all select 'OPERACIONAL', 'budget_period_accounts', count(*) from public.budget_period_accounts, org where organization_id = org.id
union all select 'OPERACIONAL', 'optimization_logs', count(*) from public.optimization_logs, org where organization_id = org.id
union all select 'OPERACIONAL', 'meta_marketing_alerts', count(*) from public.meta_marketing_alerts, org where organization_id = org.id
union all select 'OPERACIONAL', 'sync_log', count(*) from public.sync_log, org where organization_id = org.id
union all select 'VÍNCULO A DESFAZER', 'ad_accounts.client_id', count(*) from public.ad_accounts, org where organization_id = org.id and client_id is not null
order by 2;

-- ---------------------------------------------------------------------
-- ==== BLOCO 3/3 — tabelas PRESERVADAS — confirma que a limpeza não
-- deve (e não vai) tocar nestas. Execute de novo depois da limpeza
-- (03_validacao.sql já faz essa comparação automaticamente).
-- ---------------------------------------------------------------------
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select 'PRESERVADO' as tipo, 'profiles' as tabela, count(*) from public.profiles, org where organization_id = org.id
union all select 'PRESERVADO', 'google_calendar_connections', count(*) from public.google_calendar_connections, org where organization_id = org.id
union all select 'PRESERVADO', 'google_calendar_secrets', count(*) from public.google_calendar_secrets gcs join public.profiles p on p.id = gcs.profile_id, org where p.organization_id = org.id
union all select 'PRESERVADO', 'meta_integrations', count(*) from public.meta_integrations, org where organization_id = org.id
union all select 'PRESERVADO', 'meta_integration_secrets', count(*) from public.meta_integration_secrets, org where organization_id = org.id
union all select 'PRESERVADO', 'meta_marketing_integrations', count(*) from public.meta_marketing_integrations, org where organization_id = org.id
union all select 'PRESERVADO', 'meta_marketing_secrets', count(*) from public.meta_marketing_secrets, org where organization_id = org.id
union all select 'PRESERVADO', 'integration_credentials', count(*) from public.integration_credentials, org where organization_id = org.id
union all select 'PRESERVADO', 'ad_accounts (total, não removido)', count(*) from public.ad_accounts, org where organization_id = org.id
union all select 'PRESERVADO', 'financial_categories', count(*) from public.financial_categories, org where organization_id = org.id
union all select 'PRESERVADO', 'financial_accounts', count(*) from public.financial_accounts, org where organization_id = org.id
union all select 'PRESERVADO', 'cost_centers', count(*) from public.cost_centers, org where organization_id = org.id
union all select 'PRESERVADO', 'service_types', count(*) from public.service_types, org where organization_id = org.id
union all select 'PRESERVADO', 'contract_templates', count(*) from public.contract_templates, org where organization_id = org.id
union all select 'PRESERVADO', 'contract_template_sections', count(*) from public.contract_template_sections, org where organization_id = org.id
union all select 'PRESERVADO', 'contract_template_versions', count(*) from public.contract_template_versions, org where organization_id = org.id
union all select 'PRESERVADO', 'pipelines', count(*) from public.pipelines, org where organization_id = org.id
union all select 'PRESERVADO', 'pipeline_stages', count(*) from public.pipeline_stages, org where organization_id = org.id
union all select 'PRESERVADO', 'production_stages', count(*) from public.production_stages, org where organization_id = org.id
union all select 'PRESERVADO', 'lead_sources', count(*) from public.lead_sources, org where organization_id = org.id
union all select 'PRESERVADO', 'lost_reasons', count(*) from public.lost_reasons, org where organization_id = org.id
union all select 'PRESERVADO', 'commercial_availability_rules', count(*) from public.commercial_availability_rules, org where organization_id = org.id
order by 2;
