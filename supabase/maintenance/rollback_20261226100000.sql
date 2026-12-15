-- Reverte C2 e restaura as funções da C1. APAGA revisões e registros de exportação (exporte antes).
-- ATENÇÃO: apaga import_ref/origem dos benchmarks; mantém os valores.
drop function if exists public.record_growth_report_export(uuid, int), public.delete_growth_simulation(uuid), public.archive_growth_simulation(uuid, boolean),
  public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[], text, text, text),
  public.import_growth_benchmark(uuid, jsonb), public.growth_period_currencies(date, date), public.set_form_campaign_class(uuid, text);
drop table if exists public.growth_report_exports;
drop table if exists public.growth_simulation_revisions;
alter table public.growth_simulations drop column if exists purpose, drop column if exists company_name, drop column if exists recommendations, drop column if exists revision, drop column if exists archived_at;
drop index if exists public.growth_benchmarks_import_key;
alter table public.growth_benchmarks drop constraint if exists growth_benchmarks_os_has_ref, drop constraint if exists growth_benchmarks_origin, drop constraint if exists growth_benchmarks_currency,
  drop column if exists origin_class, drop column if exists currency, drop column if exists lead_definition, drop column if exists import_ref, drop column if exists import_key;
alter table public.public_forms drop column if exists campaign_class;
-- restaura as versões C1 das funções (corpo idêntico a 20261225100000)
create or replace function public.save_growth_simulation(
  p_id uuid, p_name text, p_lead_id uuid, p_niche text, p_sub_niche text, p_mode text, p_engine_version text,
  p_scenarios jsonb, p_results jsonb, p_benchmark_ids uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role'; v_snap jsonb; v_id uuid;
begin
  if p_lead_id is not null and not exists (select 1 from public.leads where id = p_lead_id and organization_id = v_org) then raise exception 'QARVON_NOT_FOUND'; end if;
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_snap from (
    select e from public.growth_simulations s, jsonb_array_elements(s.benchmark_snapshot) e where s.id = p_id and s.organization_id = v_org and (e->>'id')::uuid = any (coalesce(p_benchmark_ids, '{}'))
    union all
    select to_jsonb(b) - 'organization_id' - 'created_by' from public.growth_benchmarks b where b.organization_id = v_org and b.id = any (coalesce(p_benchmark_ids, '{}'))
      and not exists (select 1 from public.growth_simulations s2, jsonb_array_elements(s2.benchmark_snapshot) e2 where s2.id = p_id and (e2->>'id')::uuid = b.id)) x;
  begin
    if p_id is null then
      insert into public.growth_simulations (organization_id, name, created_by, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot)
      values (v_org, p_name, v_user, p_lead_id, nullif(trim(p_niche),''), nullif(trim(p_sub_niche),''), p_mode, p_engine_version, p_scenarios, p_results, v_snap) returning id into v_id;
    else
      update public.growth_simulations set name = p_name, lead_id = p_lead_id, niche = nullif(trim(p_niche),''), sub_niche = nullif(trim(p_sub_niche),''), mode = p_mode,
        engine_version = p_engine_version, scenarios = p_scenarios, results = p_results, benchmark_snapshot = v_snap, updated_at = now()
      where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user) returning id into v_id;
      if v_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
    end if;
  exception when check_violation or not_null_violation then raise exception 'QARVON_INVALID_INPUT'; end;
  return v_id;
end $$;
grant execute on function public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[]) to authenticated;

-- restaura upsert e duplicate da C1
create or replace function public.upsert_growth_benchmark(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(true); v_org uuid := (v_a->>'org')::uuid; v_id uuid;
begin
  if p_id is not null and not exists (select 1 from public.growth_benchmarks where id = p_id and organization_id = v_org) then raise exception 'QARVON_NOT_FOUND'; end if;
  begin
    if p_id is null then
      insert into public.growth_benchmarks (organization_id, niche, sub_niche, platform, region, objective, period_start, period_end, metric, value,
        metric_definition, source_kind, source, reference_date, sample_size, confidence, is_demo, created_by)
      values (v_org, p->>'niche', nullif(p->>'sub_niche',''), nullif(p->>'platform',''), nullif(p->>'region',''), nullif(p->>'objective',''),
        nullif(p->>'period_start','')::date, nullif(p->>'period_end','')::date, p->>'metric', (p->>'value')::numeric, p->>'metric_definition',
        p->>'source_kind', p->>'source', (p->>'reference_date')::date, nullif(p->>'sample_size','')::int, p->>'confidence',
        coalesce((p->>'is_demo')::boolean, false), auth.uid())
      returning id into v_id;
    else
      update public.growth_benchmarks set niche = p->>'niche', sub_niche = nullif(p->>'sub_niche',''), platform = nullif(p->>'platform',''),
        region = nullif(p->>'region',''), objective = nullif(p->>'objective',''), period_start = nullif(p->>'period_start','')::date,
        period_end = nullif(p->>'period_end','')::date, metric = p->>'metric', value = (p->>'value')::numeric, metric_definition = p->>'metric_definition',
        source_kind = p->>'source_kind', source = p->>'source', reference_date = (p->>'reference_date')::date, sample_size = nullif(p->>'sample_size','')::int,
        confidence = p->>'confidence', is_demo = coalesce((p->>'is_demo')::boolean, false), updated_at = now()
      where id = p_id and organization_id = v_org returning id into v_id;
    end if;
  exception when check_violation or invalid_text_representation or datetime_field_overflow or not_null_violation or numeric_value_out_of_range then
    raise exception 'QARVON_INVALID_INPUT';
  end;
  return v_id;
end $$;
create or replace function public.duplicate_growth_simulation(p_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role'; v_id uuid;
begin
  insert into public.growth_simulations (organization_id, name, created_by, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, duplicated_from)
  select organization_id, left('Cópia de ' || name, 120), v_user, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, id
    from public.growth_simulations where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user)
  returning id into v_id;
  if v_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  return v_id;
end $$;
