-- ROLLBACK manual de 20261228100000_market_intelligence.sql. NÃO é uma migration: executar somente à mão, após backup.
-- Volte o CÓDIGO para a versão anterior antes de executar.
-- Apaga: nichos, histórico de versões das referências e os campos novos (faixa, preferida, fonte URL etc.).
-- Aborta sem alterar nada se existirem referências com métricas novas (a versão anterior não as aceita).
-- Não restaura aprovações públicas revogadas por edições feitas depois da migration.
begin;

do $$ begin
  if exists (select 1 from public.growth_benchmarks where metric not in ('CPL','QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','AVG_TICKET','CONTRIBUTION_MARGIN','CONVERSION_DAYS')) then
    raise exception 'ROLLBACK ABORTADO: existem referências com métricas novas. Exporte-as e decida o destino antes de continuar.';
  end if;
end $$;

drop trigger growth_benchmarks_version on public.growth_benchmarks;
drop function public._growth_benchmark_version();
drop function public.save_growth_benchmark_full(uuid, jsonb);
drop function public.import_growth_benchmarks_batch(jsonb);
drop function public.save_growth_niche(uuid, jsonb);
drop table public.growth_benchmark_revisions;
drop table public.growth_niches;

create or replace function public.calc_get_public_config() returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._calc_org(); c public.growth_public_config;
begin
  select * into c from public.growth_public_config where organization_id = v_org;
  return jsonb_build_object('niches', c.niches, 'texts', c.texts, 'capture_enabled', c.capture_enabled, 'scheduling_enabled', c.scheduling_enabled,
    'notice_version', c.notice_version, 'notice_text', c.notice_text, 'promotional_option', c.promotional_option, 'variation_pct', c.variation_pct,
    'benchmarks', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'niche', b.niche, 'sub_niche', b.sub_niche, 'metric', b.metric, 'value', b.value,
        'confidence', b.confidence, 'sample_size', b.sample_size, 'origin_class', b.origin_class, 'metric_definition', b.metric_definition,
        'period_start', b.period_start, 'period_end', b.period_end, 'reference_date', b.reference_date, 'currency', b.currency, 'source_kind', b.source_kind,
        'source', case when b.origin_class in ('OS_CLIENT_DEMAND') then 'Dados operacionais agregados da Qarvon' else b.source end,
        'platform', b.platform, 'region', b.region, 'objective', b.objective, 'lead_definition', b.lead_definition, 'is_demo', false,
        'archived_at', null, 'import_ref', null) order by b.niche, b.metric)
      from public.growth_benchmarks b where b.organization_id = v_org and b.public_approved and b.archived_at is null and not b.is_demo
        and b.origin_class <> 'OS_B2B_ACQUISITION' and b.currency = 'BRL'), '[]'::jsonb));
end $$;

alter table public.growth_benchmarks
  drop constraint growth_benchmarks_metric_check, drop constraint growth_benchmarks_rate_range,
  drop constraint growth_benchmarks_cost_positive, drop constraint growth_benchmarks_range,
  drop column value_low, drop column value_high, drop column is_midpoint, drop column is_approximation, drop column is_preferred,
  drop column business_model, drop column conversion_type, drop column source_url, drop column methodology, drop column reviewed_at, drop column version;
alter table public.growth_benchmarks
  add constraint growth_benchmarks_metric_check check (metric in ('CPL','QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','AVG_TICKET','CONTRIBUTION_MARGIN','CONVERSION_DAYS')),
  add constraint growth_benchmarks_rate_range check (metric not in ('QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','CONTRIBUTION_MARGIN') or value <= 1),
  add constraint growth_benchmarks_cpl_positive check (metric <> 'CPL' or value > 0);

commit;
