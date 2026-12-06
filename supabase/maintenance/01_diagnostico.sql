-- Diagnóstico de limpeza de dados operacionais — SOMENTE LEITURA.
-- Nenhum DELETE/UPDATE neste arquivo. Mostra, para a organização
-- informada em :org_id, quantos registros cada tabela operacional tem
-- (serão removidos por 02_limpeza.sql) e confirma o estado das tabelas
-- preservadas, para conferência antes de qualquer remoção real.
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v org_id="'<uuid-da-organizacao-de-teste>'" \
--     -f supabase/maintenance/01_diagnostico.sql
--
-- Auditoria do schema (todas as tabelas efetivamente criadas em
-- supabase/migrations/*.sql, nenhum nome presumido) feita em
-- 2026-12-05 — ver docs/DECISIONS.md #70 para a classificação completa
-- removido/preservado de cada tabela e o porquê.

\set org_id :org_id

select 'Organização alvo:' as info, id, name, timezone
from public.organizations
where id = :org_id::uuid;

-- ---------------------------------------------------------------------
-- Tabelas OPERACIONAIS (serão removidas por 02_limpeza.sql, nesta
-- mesma organização). Ordem aqui é só de leitura — não é a ordem de
-- remoção (essa está em 02_limpeza.sql, que respeita as dependências).
-- ---------------------------------------------------------------------
select 'OPERACIONAL' as tipo, 'clients' as tabela, count(*) from public.clients where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'client_internal_owners', count(*) from public.client_internal_owners where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'client_services', count(*) from public.client_services where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'client_alignment_meetings', count(*) from public.client_alignment_meetings where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'leads', count(*) from public.leads where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'lead_stage_history', count(*) from public.lead_stage_history where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'lead_activities', count(*) from public.lead_activities where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'lead_submissions', count(*) from public.lead_submissions where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'lead_attribution', count(*) from public.lead_attribution where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'lead_form_events', count(*) from public.lead_form_events where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'deals', count(*) from public.deals where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'conversion_events', count(*) from public.conversion_events where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'proposals', count(*) from public.proposals where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'proposal_items', count(*) from public.proposal_items where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'contracts', count(*) from public.contracts where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'contract_versions', count(*) from public.contract_versions where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'contract_status_history', count(*) from public.contract_status_history where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'contract_services', count(*) from public.contract_services where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'receivables', count(*) from public.receivables where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'receivable_payments', count(*) from public.receivable_payments where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'receivable_category_splits', count(*) from public.receivable_category_splits where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'payables', count(*) from public.payables where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'payable_payments', count(*) from public.payable_payments where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'recurring_expense_templates', count(*) from public.recurring_expense_templates where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'production_tasks', count(*) from public.production_tasks where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'production_task_comments', count(*) from public.production_task_comments where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'production_task_stage_history', count(*) from public.production_task_stage_history where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'appointments', count(*) from public.appointments where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'appointment_attendees', count(*) from public.appointment_attendees where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'appointment_action_tokens', count(*) from public.appointment_action_tokens where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'public_booking_links', count(*) from public.public_booking_links where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'campaigns', count(*) from public.campaigns where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'ad_sets', count(*) from public.ad_sets where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'ads', count(*) from public.ads where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'ad_metrics_daily', count(*) from public.ad_metrics_daily where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'budget_periods', count(*) from public.budget_periods where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'budget_period_accounts', count(*) from public.budget_period_accounts where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'optimization_logs', count(*) from public.optimization_logs where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'meta_marketing_alerts', count(*) from public.meta_marketing_alerts where organization_id = :org_id::uuid
union all select 'OPERACIONAL', 'sync_log', count(*) from public.sync_log where organization_id = :org_id::uuid
order by 2;

-- ---------------------------------------------------------------------
-- ad_accounts: NUNCA removido — só o vínculo com cliente é desfeito.
-- Mostra quantas contas serão desvinculadas (client_id passa a null).
-- ---------------------------------------------------------------------
select 'VÍNCULO A DESFAZER' as tipo, 'ad_accounts.client_id' as coluna, count(*) as linhas_afetadas
from public.ad_accounts
where organization_id = :org_id::uuid and client_id is not null;

-- ---------------------------------------------------------------------
-- Tabelas PRESERVADAS — confirma que a limpeza não deve (e não vai)
-- tocar nestas. Execute de novo depois da limpeza (03_validacao.sql
-- já faz essa comparação automaticamente).
-- ---------------------------------------------------------------------
select 'PRESERVADO' as tipo, 'profiles' as tabela, count(*) from public.profiles where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'google_calendar_connections', count(*) from public.google_calendar_connections where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'google_calendar_secrets', count(*) from public.google_calendar_secrets gcs join public.profiles p on p.id = gcs.profile_id where p.organization_id = :org_id::uuid
union all select 'PRESERVADO', 'meta_integrations', count(*) from public.meta_integrations where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'meta_integration_secrets', count(*) from public.meta_integration_secrets where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'meta_marketing_integrations', count(*) from public.meta_marketing_integrations where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'meta_marketing_secrets', count(*) from public.meta_marketing_secrets where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'integration_credentials', count(*) from public.integration_credentials where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'ad_accounts (total, não removido)', count(*) from public.ad_accounts where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'financial_categories', count(*) from public.financial_categories where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'financial_accounts', count(*) from public.financial_accounts where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'cost_centers', count(*) from public.cost_centers where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'service_types', count(*) from public.service_types where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'contract_templates', count(*) from public.contract_templates where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'contract_template_sections', count(*) from public.contract_template_sections where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'contract_template_versions', count(*) from public.contract_template_versions where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'pipelines', count(*) from public.pipelines where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'pipeline_stages', count(*) from public.pipeline_stages where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'production_stages', count(*) from public.production_stages where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'lead_sources', count(*) from public.lead_sources where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'lost_reasons', count(*) from public.lost_reasons where organization_id = :org_id::uuid
union all select 'PRESERVADO', 'commercial_availability_rules', count(*) from public.commercial_availability_rules where organization_id = :org_id::uuid
order by 2;
