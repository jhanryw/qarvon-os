-- ROLLBACK manual de 20261230100000_ad_account_budget.sql. NÃO é uma migration: executar somente à mão, após backup.
-- Volte o CÓDIGO para a versão anterior antes de executar.
-- Apaga: configurações, registros de saldo/recargas, eventos e dados informados pela Meta.
-- Alertas de saldo ativos são marcados como resolvidos (o código anterior os contaria como desvio de orçamento).
begin;
update public.meta_marketing_alerts set resolved_at = greatest(now(), first_seen_at)
  where resolved_at is null and type = 'LOW_BALANCE';
drop table public.ad_budget_events;
drop table public.ad_budget_entries;
drop table public.ad_budget_api_snapshots;
drop table public.ad_budget_settings;
drop function public._ad_budget_entry_defaults();
commit;
