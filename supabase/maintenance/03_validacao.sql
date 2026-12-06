-- Validação pós-limpeza — SOMENTE LEITURA. Confirma que 02_limpeza.sql
-- funcionou: zero linhas operacionais restantes para a organização,
-- nenhum registro órfão, tabelas preservadas intactas.
--
-- USO: cole este script inteiro no SQL Editor do Supabase Studio. Ele
-- é dividido em 4 BLOCOS (cada um termina com ";"); o SQL Editor mostra
-- o resultado do ÚLTIMO comando executado quando vários são colados
-- juntos — para ver o resultado de CADA bloco, selecione o texto de um
-- bloco por vez e rode só a seleção (Cmd/Ctrl+Enter), ou rode um bloco,
-- anote o resultado, limpe e cole o próximo.
--
-- Organização alvo definida abaixo, em um único lugar fácil de
-- conferir antes de rodar. Troque o UUID aqui se for usar este script
-- para outra organização.
--
-- Toda linha abaixo com contagem diferente de zero no BLOCO 1, ou
-- "FALHOU" no BLOCO 2, indica que algo não foi removido/desvinculado
-- como esperado — investigue antes de considerar a limpeza concluída.

-- ---------------------------------------------------------------------
-- ==== BLOCO 1/4 — tabelas operacionais — todas devem retornar 0.
-- ---------------------------------------------------------------------
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select tabela, linhas_restantes, case when linhas_restantes = 0 then 'OK' else 'FALHOU — ainda há dados' end as status
from (
  select 'clients' as tabela, count(*) as linhas_restantes from public.clients, org where organization_id = org.id
  union all select 'client_internal_owners', count(*) from public.client_internal_owners, org where organization_id = org.id
  union all select 'client_services', count(*) from public.client_services, org where organization_id = org.id
  union all select 'client_alignment_meetings', count(*) from public.client_alignment_meetings, org where organization_id = org.id
  union all select 'leads', count(*) from public.leads, org where organization_id = org.id
  union all select 'lead_stage_history', count(*) from public.lead_stage_history, org where organization_id = org.id
  union all select 'lead_activities', count(*) from public.lead_activities, org where organization_id = org.id
  union all select 'lead_submissions', count(*) from public.lead_submissions, org where organization_id = org.id
  union all select 'lead_attribution', count(*) from public.lead_attribution, org where organization_id = org.id
  union all select 'lead_form_events', count(*) from public.lead_form_events, org where organization_id = org.id
  union all select 'deals', count(*) from public.deals, org where organization_id = org.id
  union all select 'conversion_events', count(*) from public.conversion_events, org where organization_id = org.id
  union all select 'proposals', count(*) from public.proposals, org where organization_id = org.id
  union all select 'proposal_items', count(*) from public.proposal_items, org where organization_id = org.id
  union all select 'contracts', count(*) from public.contracts, org where organization_id = org.id
  union all select 'contract_versions', count(*) from public.contract_versions, org where organization_id = org.id
  union all select 'contract_status_history', count(*) from public.contract_status_history, org where organization_id = org.id
  union all select 'contract_services', count(*) from public.contract_services, org where organization_id = org.id
  union all select 'receivables', count(*) from public.receivables, org where organization_id = org.id
  union all select 'receivable_payments', count(*) from public.receivable_payments, org where organization_id = org.id
  union all select 'receivable_category_splits', count(*) from public.receivable_category_splits, org where organization_id = org.id
  union all select 'payables', count(*) from public.payables, org where organization_id = org.id
  union all select 'payable_payments', count(*) from public.payable_payments, org where organization_id = org.id
  union all select 'recurring_expense_templates', count(*) from public.recurring_expense_templates, org where organization_id = org.id
  union all select 'production_tasks', count(*) from public.production_tasks, org where organization_id = org.id
  union all select 'production_task_comments', count(*) from public.production_task_comments, org where organization_id = org.id
  union all select 'production_task_stage_history', count(*) from public.production_task_stage_history, org where organization_id = org.id
  union all select 'appointments', count(*) from public.appointments, org where organization_id = org.id
  union all select 'appointment_attendees', count(*) from public.appointment_attendees, org where organization_id = org.id
  union all select 'appointment_action_tokens', count(*) from public.appointment_action_tokens, org where organization_id = org.id
  union all select 'public_booking_links', count(*) from public.public_booking_links, org where organization_id = org.id
  union all select 'campaigns', count(*) from public.campaigns, org where organization_id = org.id
  union all select 'ad_sets', count(*) from public.ad_sets, org where organization_id = org.id
  union all select 'ads', count(*) from public.ads, org where organization_id = org.id
  union all select 'ad_metrics_daily', count(*) from public.ad_metrics_daily, org where organization_id = org.id
  union all select 'budget_periods', count(*) from public.budget_periods, org where organization_id = org.id
  union all select 'budget_period_accounts', count(*) from public.budget_period_accounts, org where organization_id = org.id
  union all select 'optimization_logs', count(*) from public.optimization_logs, org where organization_id = org.id
  union all select 'meta_marketing_alerts', count(*) from public.meta_marketing_alerts, org where organization_id = org.id
  union all select 'sync_log', count(*) from public.sync_log, org where organization_id = org.id
) t
order by tabela;

-- ---------------------------------------------------------------------
-- ==== BLOCO 2/4 — ad_accounts da organização: deve existir (não
-- removido), mas sem nenhum vínculo a cliente (todos os clientes de
-- teste já foram removidos no passo anterior).
-- ---------------------------------------------------------------------
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select
  count(*) as total_contas_preservadas,
  count(*) filter (where client_id is not null) as contas_ainda_vinculadas_a_cliente,
  case when count(*) filter (where client_id is not null) = 0 then 'OK' else 'FALHOU — ainda há vínculo' end as status
from public.ad_accounts, org
where organization_id = org.id;

-- ---------------------------------------------------------------------
-- ==== BLOCO 3/4 — tabelas preservadas — compare manualmente com o
-- resultado do BLOCO 3 de 01_diagnostico.sql rodado ANTES da limpeza —
-- os números abaixo devem ser idênticos.
-- ---------------------------------------------------------------------
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select 'profiles' as tabela, count(*) as linhas from public.profiles, org where organization_id = org.id
union all select 'google_calendar_connections', count(*) from public.google_calendar_connections, org where organization_id = org.id
union all select 'meta_integrations', count(*) from public.meta_integrations, org where organization_id = org.id
union all select 'meta_integration_secrets', count(*) from public.meta_integration_secrets, org where organization_id = org.id
union all select 'meta_marketing_integrations', count(*) from public.meta_marketing_integrations, org where organization_id = org.id
union all select 'meta_marketing_secrets', count(*) from public.meta_marketing_secrets, org where organization_id = org.id
union all select 'integration_credentials', count(*) from public.integration_credentials, org where organization_id = org.id
union all select 'financial_categories', count(*) from public.financial_categories, org where organization_id = org.id
union all select 'financial_accounts', count(*) from public.financial_accounts, org where organization_id = org.id
union all select 'cost_centers', count(*) from public.cost_centers, org where organization_id = org.id
union all select 'service_types', count(*) from public.service_types, org where organization_id = org.id
union all select 'contract_templates', count(*) from public.contract_templates, org where organization_id = org.id
union all select 'pipelines', count(*) from public.pipelines, org where organization_id = org.id
union all select 'production_stages', count(*) from public.production_stages, org where organization_id = org.id
union all select 'lead_sources', count(*) from public.lead_sources, org where organization_id = org.id
union all select 'lost_reasons', count(*) from public.lost_reasons, org where organization_id = org.id
union all select 'commercial_availability_rules', count(*) from public.commercial_availability_rules, org where organization_id = org.id
order by tabela;

-- ---------------------------------------------------------------------
-- ==== BLOCO 4/4 — descriptografia dos tokens após a limpeza —
-- confirma que nenhum segredo foi tocado/corrompido. Requer a chave de
-- cifragem real do ambiente (nunca rode isto com uma chave de teste em
-- produção). Comentado de propósito — descomente e informe a chave
-- manualmente se quiser validar neste momento; já é coberto por
-- lib/finance/mutations.test.ts / lib/google/oauth.test.ts fora de
-- produção.
-- ---------------------------------------------------------------------
-- with org as (
--   select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
-- )
-- select public.get_google_refresh_token(p.id, '<GOOGLE_TOKEN_ENCRYPTION_KEY real>')
--   from public.profiles p, org where p.organization_id = org.id and p.id in (
--     select profile_id from public.google_calendar_secrets
--   );
