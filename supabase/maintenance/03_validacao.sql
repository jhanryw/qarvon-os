-- Validação pós-limpeza — SOMENTE LEITURA. Confirma que 02_limpeza.sql
-- funcionou: zero linhas operacionais restantes para a organização,
-- nenhum registro órfão, tabelas preservadas intactas.
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v org_id="'<uuid-da-organizacao-de-teste>'" \
--     -f supabase/maintenance/03_validacao.sql
--
-- Toda linha abaixo com contagem diferente de zero na seção 1, ou
-- "sim"/valor positivo na seção 2 (órfãos), indica que algo não foi
-- removido como esperado — investigue antes de considerar a limpeza
-- concluída.

\set org_id :org_id

-- ---------------------------------------------------------------------
-- 1) Tabelas operacionais — todas devem retornar 0.
-- ---------------------------------------------------------------------
select tabela, linhas_restantes, case when linhas_restantes = 0 then 'OK' else 'FALHOU — ainda há dados' end as status
from (
  select 'clients' as tabela, count(*) as linhas_restantes from public.clients where organization_id = :org_id::uuid
  union all select 'client_internal_owners', count(*) from public.client_internal_owners where organization_id = :org_id::uuid
  union all select 'client_services', count(*) from public.client_services where organization_id = :org_id::uuid
  union all select 'client_alignment_meetings', count(*) from public.client_alignment_meetings where organization_id = :org_id::uuid
  union all select 'leads', count(*) from public.leads where organization_id = :org_id::uuid
  union all select 'lead_stage_history', count(*) from public.lead_stage_history where organization_id = :org_id::uuid
  union all select 'lead_activities', count(*) from public.lead_activities where organization_id = :org_id::uuid
  union all select 'lead_submissions', count(*) from public.lead_submissions where organization_id = :org_id::uuid
  union all select 'lead_attribution', count(*) from public.lead_attribution where organization_id = :org_id::uuid
  union all select 'lead_form_events', count(*) from public.lead_form_events where organization_id = :org_id::uuid
  union all select 'deals', count(*) from public.deals where organization_id = :org_id::uuid
  union all select 'conversion_events', count(*) from public.conversion_events where organization_id = :org_id::uuid
  union all select 'proposals', count(*) from public.proposals where organization_id = :org_id::uuid
  union all select 'proposal_items', count(*) from public.proposal_items where organization_id = :org_id::uuid
  union all select 'contracts', count(*) from public.contracts where organization_id = :org_id::uuid
  union all select 'contract_versions', count(*) from public.contract_versions where organization_id = :org_id::uuid
  union all select 'contract_status_history', count(*) from public.contract_status_history where organization_id = :org_id::uuid
  union all select 'contract_services', count(*) from public.contract_services where organization_id = :org_id::uuid
  union all select 'receivables', count(*) from public.receivables where organization_id = :org_id::uuid
  union all select 'receivable_payments', count(*) from public.receivable_payments where organization_id = :org_id::uuid
  union all select 'receivable_category_splits', count(*) from public.receivable_category_splits where organization_id = :org_id::uuid
  union all select 'payables', count(*) from public.payables where organization_id = :org_id::uuid
  union all select 'payable_payments', count(*) from public.payable_payments where organization_id = :org_id::uuid
  union all select 'recurring_expense_templates', count(*) from public.recurring_expense_templates where organization_id = :org_id::uuid
  union all select 'production_tasks', count(*) from public.production_tasks where organization_id = :org_id::uuid
  union all select 'production_task_comments', count(*) from public.production_task_comments where organization_id = :org_id::uuid
  union all select 'production_task_stage_history', count(*) from public.production_task_stage_history where organization_id = :org_id::uuid
  union all select 'appointments', count(*) from public.appointments where organization_id = :org_id::uuid
  union all select 'appointment_attendees', count(*) from public.appointment_attendees where organization_id = :org_id::uuid
  union all select 'appointment_action_tokens', count(*) from public.appointment_action_tokens where organization_id = :org_id::uuid
  union all select 'public_booking_links', count(*) from public.public_booking_links where organization_id = :org_id::uuid
  union all select 'campaigns', count(*) from public.campaigns where organization_id = :org_id::uuid
  union all select 'ad_sets', count(*) from public.ad_sets where organization_id = :org_id::uuid
  union all select 'ads', count(*) from public.ads where organization_id = :org_id::uuid
  union all select 'ad_metrics_daily', count(*) from public.ad_metrics_daily where organization_id = :org_id::uuid
  union all select 'budget_periods', count(*) from public.budget_periods where organization_id = :org_id::uuid
  union all select 'budget_period_accounts', count(*) from public.budget_period_accounts where organization_id = :org_id::uuid
  union all select 'optimization_logs', count(*) from public.optimization_logs where organization_id = :org_id::uuid
  union all select 'meta_marketing_alerts', count(*) from public.meta_marketing_alerts where organization_id = :org_id::uuid
  union all select 'sync_log', count(*) from public.sync_log where organization_id = :org_id::uuid
) t
order by tabela;

-- ---------------------------------------------------------------------
-- 2) ad_accounts da organização: deve existir (não removido), mas sem
--    nenhum vínculo a cliente (todos os clientes de teste já foram
--    removidos no passo anterior).
-- ---------------------------------------------------------------------
select
  count(*) as total_contas_preservadas,
  count(*) filter (where client_id is not null) as contas_ainda_vinculadas_a_cliente,
  case when count(*) filter (where client_id is not null) = 0 then 'OK' else 'FALHOU — ainda há vínculo' end as status
from public.ad_accounts
where organization_id = :org_id::uuid;

-- ---------------------------------------------------------------------
-- 3) Tabelas preservadas — não devem ter sido alteradas pela limpeza.
--    Compare manualmente com o resultado de 01_diagnostico.sql rodado
--    ANTES da limpeza — os números abaixo devem ser idênticos.
-- ---------------------------------------------------------------------
select 'profiles' as tabela, count(*) as linhas from public.profiles where organization_id = :org_id::uuid
union all select 'google_calendar_connections', count(*) from public.google_calendar_connections where organization_id = :org_id::uuid
union all select 'meta_integrations', count(*) from public.meta_integrations where organization_id = :org_id::uuid
union all select 'meta_integration_secrets', count(*) from public.meta_integration_secrets where organization_id = :org_id::uuid
union all select 'meta_marketing_integrations', count(*) from public.meta_marketing_integrations where organization_id = :org_id::uuid
union all select 'meta_marketing_secrets', count(*) from public.meta_marketing_secrets where organization_id = :org_id::uuid
union all select 'integration_credentials', count(*) from public.integration_credentials where organization_id = :org_id::uuid
union all select 'financial_categories', count(*) from public.financial_categories where organization_id = :org_id::uuid
union all select 'financial_accounts', count(*) from public.financial_accounts where organization_id = :org_id::uuid
union all select 'cost_centers', count(*) from public.cost_centers where organization_id = :org_id::uuid
union all select 'service_types', count(*) from public.service_types where organization_id = :org_id::uuid
union all select 'contract_templates', count(*) from public.contract_templates where organization_id = :org_id::uuid
union all select 'pipelines', count(*) from public.pipelines where organization_id = :org_id::uuid
union all select 'production_stages', count(*) from public.production_stages where organization_id = :org_id::uuid
union all select 'lead_sources', count(*) from public.lead_sources where organization_id = :org_id::uuid
union all select 'lost_reasons', count(*) from public.lost_reasons where organization_id = :org_id::uuid
union all select 'commercial_availability_rules', count(*) from public.commercial_availability_rules where organization_id = :org_id::uuid
order by tabela;

-- ---------------------------------------------------------------------
-- 4) Descriptografia dos tokens após a limpeza — confirma que nenhum
--    segredo foi tocado/corrompido. Requer a chave de cifragem real do
--    ambiente (nunca rode isto com uma chave de teste em produção).
--    Comentado de propósito — descomente e informe a chave manualmente
--    se quiser validar neste momento; já é coberto por
--    lib/finance/mutations.test.ts / lib/google/oauth.test.ts fora de
--    produção.
-- ---------------------------------------------------------------------
-- select public.get_google_refresh_token(p.id, '<GOOGLE_TOKEN_ENCRYPTION_KEY real>')
--   from public.profiles p where p.organization_id = :org_id::uuid and p.id in (
--     select profile_id from public.google_calendar_secrets
--   );
