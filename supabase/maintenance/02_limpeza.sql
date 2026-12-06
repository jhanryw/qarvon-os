-- Limpeza de dados operacionais de uma organização — EXECUÇÃO MANUAL,
-- ÚNICA, pelo proprietário. Nunca roda automaticamente (não está em
-- supabase/migrations/, não é chamado por nenhum job nem endpoint).
--
-- Antes de executar:
--   1. Rode 01_diagnostico.sql e confira os números.
--   2. Suspenda os três cron jobs no EasyPanel (README.md desta pasta).
--   3. Gere um backup (docs/DEPLOY_CHECKLIST.md §1) — esta operação é
--      irreversível fora de um restore de backup.
--
-- USO: cole este script inteiro no SQL Editor do Supabase Studio e
-- clique em "Run". SQL puro, sem metacomandos de psql — compatível com
-- o SQL Editor, que executa tudo dentro de uma única transação
-- implícita por padrão (e o BEGIN/COMMIT abaixo deixam isso explícito).
--
-- Organização alvo definida abaixo, em um único lugar fácil de
-- conferir antes de rodar. Troque o UUID aqui se for usar este script
-- para outra organização.
--
-- Garantias deste script:
--   - Tudo dentro de UMA transação (BEGIN...COMMIT): se qualquer
--     instrução falhar (ex.: FK inesperada), a transação inteira é
--     abortada e NADA é removido — não precisa de rollback manual.
--   - Idempotente: cada DELETE é "where organization_id = <uuid>" — uma
--     segunda execução encontra 0 linhas e não falha.
--   - Nunca toca outra organização (todo filtro é por organization_id).
--   - Nunca usa TRUNCATE, DROP TABLE nem desativa constraint alguma —
--     só DELETE/UPDATE linha a linha, filtrados.
--   - Ordem dos DELETEs respeita as foreign keys reais do schema
--     (filho antes do pai) — auditado em supabase/migrations/*.sql,
--     não presumido (docs/DECISIONS.md #70). Se a ordem abaixo estiver
--     errada para algum caso não previsto, o próprio Postgres rejeita a
--     instrução com erro de FK e a transação inteira é abortada — nunca
--     deixa dado parcialmente removido.
--   - integration_credentials, google_calendar_connections/secrets,
--     meta_integrations/secrets, meta_marketing_integrations/secrets,
--     financial_categories, financial_accounts, cost_centers,
--     service_types, contract_templates e suas seções/versões,
--     pipelines/pipeline_stages, production_stages, lead_sources,
--     lost_reasons, commercial_availability_rules, profiles e
--     organizations NUNCA são tocados por este script.
--   - ad_accounts NUNCA é removido — só o vínculo com cliente é
--     desfeito (client_id = null) para as contas vinculadas a um
--     cliente desta organização que está sendo removido.

begin;

-- Variável de sessão com o UUID da organização alvo — definida UMA vez
-- aqui, usada em todo o resto do script via current_setting(). Troque
-- só este valor para reaproveitar o script com outra organização.
-- set_config(..., false) = vale para toda a transação, não só o
-- próximo comando (equivalente ao :org_id do psql, mas em SQL puro).
select set_config('qarvon.limpeza_org_id', '630ed71e-c5b2-4a92-9c78-470e97d2e34e', false);

-- Confirma que a organização existe antes de prosseguir — erro
-- explícito e imediato (divisão por zero, de propósito) se o UUID
-- estiver errado, em vez de "0 linhas afetadas" silencioso em tudo o
-- que segue. A transação é abortada pelo próprio erro, nada é
-- alterado.
select 1 / count(*) as organizacao_encontrada
from public.organizations
where id = current_setting('qarvon.limpeza_org_id')::uuid;

-- 1) Nível mais profundo — linhas que dependem de outras linhas
--    operacionais (nunca de tabelas preservadas).
delete from public.receivable_category_splits where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.receivable_payments where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.payable_payments where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.appointment_attendees where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.appointment_action_tokens where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.public_booking_links where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.production_task_comments where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.production_task_stage_history where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.contract_status_history where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.lead_stage_history where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.lead_activities where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.lead_attribution where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.lead_form_events where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.conversion_events where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.optimization_logs where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.meta_marketing_alerts where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.sync_log where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.ad_metrics_daily where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.budget_period_accounts where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.ads where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.client_internal_owners where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.lead_submissions where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;

-- 2) Nível intermediário.
delete from public.receivables where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.payables where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.recurring_expense_templates where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.contract_services where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.contract_versions where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.proposal_items where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.ad_sets where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.budget_periods where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.appointments where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.production_tasks where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.client_alignment_meetings where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;

-- 3) Nível superior — ainda dependente de clients/leads, mas já sem
--    filhos restantes.
delete from public.contracts where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.proposals where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.campaigns where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.deals where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.client_services where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;

-- 4) Desfaz SÓ o vínculo de ad_accounts com clientes desta organização
--    que serão removidos no próximo passo — a conta de anúncio em si
--    nunca é apagada (pedido explícito do proprietário).
update public.ad_accounts
  set client_id = null
  where organization_id = current_setting('qarvon.limpeza_org_id')::uuid
    and client_id is not null;

-- 5) Raiz — leads e clientes, só depois de toda referência removida.
delete from public.leads where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;
delete from public.clients where organization_id = current_setting('qarvon.limpeza_org_id')::uuid;

commit;
