-- Etapa 4 (gestão de contas de anúncio, briefing de correções da
-- integração Meta) — colunas necessárias para as ações administrativas
-- que faltavam na interface:
--
-- * `auto_sync_enabled`: permite desativar a sincronização automática
--   (agendada) de uma conta sem desvinculá-la do cliente nem apagar
--   nada — a sincronização MANUAL continua disponível de qualquer jeito
--   (docs/specs/03-meta-marketing.md §4, ação "desativar"/"reativar
--   sincronização" do briefing).
-- * `removed_at`: remoção local (soft delete) do cadastro da conta —
--   nunca exclui a conta/campanhas/ativos na Meta (só read-only sempre),
--   e nunca apaga `ad_metrics_daily`/`campaigns`/`ad_sets`/`ads` já
--   sincronizados (histórico preservado, CLAUDE.md §6). Uma conta
--   removida continua existindo na Meta e pode ser descoberta de novo
--   por `discoverAdAccountsAction` se o token ainda tiver acesso a ela —
--   comportamento documentado explicitamente na UI (briefing: "Informar
--   esse comportamento").
alter table public.ad_accounts
  add column auto_sync_enabled boolean not null default true,
  add column removed_at timestamptz;

comment on column public.ad_accounts.auto_sync_enabled is
  'Quando false, a varredura agendada (listAdAccountsDueForSync/listAllAdAccountsDueForSync) ignora esta conta. Sincronização manual não é afetada.';
comment on column public.ad_accounts.removed_at is
  'Remoção local (soft delete) do cadastro — nunca afeta a conta/ativos na Meta nem métricas já sincronizadas. Rediscovery (importDiscoveredAdAccounts) limpa este campo automaticamente se a conta reaparecer na Meta.';
