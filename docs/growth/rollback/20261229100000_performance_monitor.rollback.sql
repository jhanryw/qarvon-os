-- ROLLBACK manual de 20261229100000_performance_monitor.sql. NÃO é uma migration: executar somente à mão, após backup.
-- Volte o CÓDIGO para a versão anterior antes de executar.
-- Apaga: modelos, vínculos, parâmetros e TODOS os relatórios de performance.
-- Alertas de performance não são apagados: os ativos são marcados como resolvidos (o código anterior os contaria como desvio de verba).
begin;

update public.meta_marketing_alerts set resolved_at = greatest(now(), first_seen_at)
  where resolved_at is null and type in ('PERFORMANCE_CRITICAL','SPEND_WITHOUT_RESULT');

drop table public.performance_reports;
drop table public.performance_campaign_links;
drop table public.performance_profiles;
drop table public.performance_settings;
drop function public._performance_check_owner();
alter table public.growth_niches drop constraint growth_niches_id_org;

commit;
