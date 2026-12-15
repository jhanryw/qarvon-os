-- C2 — Growth Calculator: origem dos benchmarks, importação do OS, revisões, arquivamento, exclusão segura e registro de exportações.
-- Aditiva sobre a C1 (20261225100000). Nenhum dado semeado.

-- ---------- benchmarks: classe de origem obrigatória
alter table public.growth_benchmarks
  add column origin_class text, add column currency text not null default 'BRL',
  add column lead_definition text, add column import_ref jsonb, add column import_key text;
update public.growth_benchmarks set origin_class = case source_kind
  when 'MARKET_RESEARCH' then 'EXTERNAL_MARKET' when 'CLIENT_CAMPAIGN' then 'OS_CLIENT_DEMAND' when 'OWN_CAMPAIGN' then 'OS_B2B_ACQUISITION' else 'MANUAL' end;
alter table public.growth_benchmarks
  alter column origin_class set not null,
  add constraint growth_benchmarks_origin check (origin_class in ('OS_B2B_ACQUISITION','OS_CLIENT_DEMAND','EXTERNAL_MARKET','MANUAL')),
  add constraint growth_benchmarks_currency check (length(currency) = 3),
  add constraint growth_benchmarks_os_has_ref check (origin_class not in ('OS_B2B_ACQUISITION','OS_CLIENT_DEMAND') or import_ref is not null or source_kind in ('OWN_CAMPAIGN','CLIENT_CAMPAIGN'));
create unique index growth_benchmarks_import_key on public.growth_benchmarks (organization_id, import_key) where import_key is not null;

-- classificação da campanha de cada formulário (não classificado = não importável)
alter table public.public_forms add column campaign_class text check (campaign_class in ('B2B_ACQUISITION','CLIENT_DEMAND'));

create or replace function public.set_form_campaign_class(p_form_id uuid, p_class text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid;
begin
  if p_class is not null and p_class not in ('B2B_ACQUISITION','CLIENT_DEMAND') then raise exception 'QARVON_INVALID_INPUT'; end if;
  update public.public_forms set campaign_class = p_class where id = p_form_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

-- cadastro manual: não pode declarar origem OS
create or replace function public.upsert_growth_benchmark(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(true); v_org uuid := (v_a->>'org')::uuid; v_id uuid; v_class text := coalesce(p->>'origin_class', 'MANUAL');
begin
  if v_class not in ('EXTERNAL_MARKET','MANUAL') then raise exception 'QARVON_INVALID_INPUT'; end if;
  if p_id is not null and not exists (select 1 from public.growth_benchmarks where id = p_id and organization_id = v_org and import_ref is null) then raise exception 'QARVON_NOT_FOUND'; end if;
  begin
    if p_id is null then
      insert into public.growth_benchmarks (organization_id, niche, sub_niche, platform, region, objective, period_start, period_end, metric, value,
        metric_definition, source_kind, source, reference_date, sample_size, confidence, is_demo, created_by, origin_class, currency, lead_definition)
      values (v_org, p->>'niche', nullif(p->>'sub_niche',''), nullif(p->>'platform',''), nullif(p->>'region',''), nullif(p->>'objective',''),
        nullif(p->>'period_start','')::date, nullif(p->>'period_end','')::date, p->>'metric', (p->>'value')::numeric, p->>'metric_definition',
        p->>'source_kind', p->>'source', (p->>'reference_date')::date, nullif(p->>'sample_size','')::int, p->>'confidence',
        coalesce((p->>'is_demo')::boolean, false), auth.uid(), v_class, coalesce(nullif(p->>'currency',''), 'BRL'), nullif(p->>'lead_definition',''))
      returning id into v_id;
    else
      update public.growth_benchmarks set niche = p->>'niche', sub_niche = nullif(p->>'sub_niche',''), platform = nullif(p->>'platform',''),
        region = nullif(p->>'region',''), objective = nullif(p->>'objective',''), period_start = nullif(p->>'period_start','')::date,
        period_end = nullif(p->>'period_end','')::date, metric = p->>'metric', value = (p->>'value')::numeric, metric_definition = p->>'metric_definition',
        source_kind = p->>'source_kind', source = p->>'source', reference_date = (p->>'reference_date')::date, sample_size = nullif(p->>'sample_size','')::int,
        confidence = p->>'confidence', is_demo = coalesce((p->>'is_demo')::boolean, false), origin_class = v_class,
        currency = coalesce(nullif(p->>'currency',''), 'BRL'), lead_definition = nullif(p->>'lead_definition',''), updated_at = now()
      where id = p_id and organization_id = v_org returning id into v_id;
    end if;
  exception when check_violation or invalid_text_representation or datetime_field_overflow or not_null_violation or numeric_value_out_of_range then
    raise exception 'QARVON_INVALID_INPUT';
  end;
  return v_id;
end $$;

-- importação confirmada pelo ADMIN: a origem vem da classificação do FORMULÁRIO (nunca do cliente da requisição)
create or replace function public.import_growth_benchmark(p_form_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid; v_f public.public_forms; v_id uuid; v_class text; v_key text;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_f.campaign_class is null then raise exception 'QARVON_INVALID_INPUT'; end if;
  v_class := case v_f.campaign_class when 'B2B_ACQUISITION' then 'OS_B2B_ACQUISITION' else 'OS_CLIENT_DEMAND' end;
  v_key := p_form_id::text || '|' || (p->>'period_start') || '|' || (p->>'period_end') || '|' || (p->>'metric');
  begin
    insert into public.growth_benchmarks (organization_id, niche, sub_niche, platform, region, objective, period_start, period_end, metric, value,
      metric_definition, source_kind, source, reference_date, sample_size, confidence, created_by, origin_class, currency, lead_definition, import_ref, import_key)
    values (v_org, coalesce(v_f.macro_niche, v_f.name), v_f.sub_niche, 'Meta', null, null, (p->>'period_start')::date, (p->>'period_end')::date, p->>'metric',
      (p->>'value')::numeric, p->>'metric_definition', case v_class when 'OS_B2B_ACQUISITION' then 'OWN_CAMPAIGN' else 'CLIENT_CAMPAIGN' end,
      'Qarvon OS · formulário ' || v_f.slug, current_date, (p->>'sample_size')::int, p->>'confidence', auth.uid(), v_class, coalesce(p->>'currency','BRL'),
      p->>'lead_definition', coalesce(p->'import_ref', '{}'::jsonb) || jsonb_build_object('form_id', p_form_id, 'form_slug', v_f.slug), v_key)
    on conflict (organization_id, import_key) where import_key is not null do nothing
    returning id into v_id;
  exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then
    raise exception 'QARVON_INVALID_INPUT';
  end;
  return v_id; -- null = já importado para este formulário/período/métrica
end $$;

create or replace function public.growth_period_currencies(p_from date, p_to date)
returns text[] language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid;
begin
  return coalesce((select array_agg(distinct m.currency order by m.currency) from public.ad_metrics_daily m
    where m.organization_id = v_org and m.metric_date between p_from and p_to), '{}');
end $$;

-- ---------- simulações: revisões, arquivamento, exportações
alter table public.growth_simulations
  add column purpose text not null default 'CLIENT_DEMAND' check (purpose in ('CLIENT_DEMAND','B2B_ACQUISITION')),
  add column company_name text check (company_name is null or length(company_name) <= 160),
  add column recommendations text check (recommendations is null or length(recommendations) <= 4000),
  add column revision integer not null default 1,
  add column archived_at timestamptz;

create table public.growth_simulation_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  simulation_id uuid not null,
  revision integer not null check (revision >= 1),
  name text not null, purpose text not null, company_name text, recommendations text, lead_id uuid, niche text, sub_niche text, mode text not null,
  engine_version text not null, scenarios jsonb not null, results jsonb not null, benchmark_snapshot jsonb not null,
  created_by uuid not null, created_at timestamptz not null default now(),
  unique (simulation_id, revision),
  foreign key (simulation_id, organization_id) references public.growth_simulations (id, organization_id) on delete cascade
);
create table public.growth_report_exports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  simulation_id uuid not null, revision integer not null, exported_by uuid not null, exported_at timestamptz not null default now(),
  foreign key (simulation_id, organization_id) references public.growth_simulations (id, organization_id) on delete restrict
);
insert into public.growth_simulation_revisions (organization_id, simulation_id, revision, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, created_by, created_at)
  select organization_id, id, 1, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, created_by, created_at from public.growth_simulations;

alter table public.growth_simulation_revisions enable row level security;
alter table public.growth_report_exports enable row level security;
revoke all on public.growth_simulation_revisions, public.growth_report_exports from anon, authenticated;
grant select on public.growth_simulation_revisions, public.growth_report_exports to authenticated;
create policy growth_revisions_read on public.growth_simulation_revisions for select to authenticated
  using (organization_id = public.current_profile_organization_id() and exists (select 1 from public.growth_simulations s where s.id = simulation_id and s.organization_id = organization_id));
create policy growth_exports_read on public.growth_report_exports for select to authenticated
  using (organization_id = public.current_profile_organization_id() and exists (select 1 from public.growth_simulations s where s.id = simulation_id and s.organization_id = organization_id));

drop function public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[]);
-- Cada salvamento gera uma REVISÃO imutável (o que foi apresentado fica preservado).
create or replace function public.save_growth_simulation(
  p_id uuid, p_name text, p_lead_id uuid, p_niche text, p_sub_niche text, p_mode text, p_engine_version text,
  p_scenarios jsonb, p_results jsonb, p_benchmark_ids uuid[], p_purpose text, p_company text, p_recommendations text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role';
  v_snap jsonb; v_id uuid; v_rev int; v_s public.growth_simulations;
begin
  if p_lead_id is not null and not exists (select 1 from public.leads where id = p_lead_id and organization_id = v_org) then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_id is not null then
    select * into v_s from public.growth_simulations where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user) for update;
    if not found then raise exception 'QARVON_NOT_FOUND'; end if;
    if v_s.archived_at is not null then raise exception 'QARVON_ARCHIVED'; end if;
  end if;
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_snap from (
    select e from public.growth_simulations s, jsonb_array_elements(s.benchmark_snapshot) e
      where s.id = p_id and s.organization_id = v_org and (e->>'id')::uuid = any (coalesce(p_benchmark_ids, '{}'))
    union all
    select to_jsonb(b) - 'organization_id' - 'created_by' from public.growth_benchmarks b
      where b.organization_id = v_org and b.id = any (coalesce(p_benchmark_ids, '{}'))
        and not exists (select 1 from public.growth_simulations s2, jsonb_array_elements(s2.benchmark_snapshot) e2 where s2.id = p_id and (e2->>'id')::uuid = b.id)
  ) x;
  begin
    if p_id is null then
      insert into public.growth_simulations (organization_id, name, created_by, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, purpose, company_name, recommendations, revision)
      values (v_org, p_name, v_user, p_lead_id, nullif(trim(p_niche),''), nullif(trim(p_sub_niche),''), p_mode, p_engine_version, p_scenarios, p_results, v_snap,
              coalesce(p_purpose,'CLIENT_DEMAND'), nullif(trim(p_company),''), nullif(trim(p_recommendations),''), 1)
      returning id, revision into v_id, v_rev;
    else
      update public.growth_simulations set name = p_name, lead_id = p_lead_id, niche = nullif(trim(p_niche),''), sub_niche = nullif(trim(p_sub_niche),''), mode = p_mode,
        engine_version = p_engine_version, scenarios = p_scenarios, results = p_results, benchmark_snapshot = v_snap, purpose = coalesce(p_purpose,'CLIENT_DEMAND'),
        company_name = nullif(trim(p_company),''), recommendations = nullif(trim(p_recommendations),''), revision = revision + 1, updated_at = now()
      where id = p_id returning id, revision into v_id, v_rev;
    end if;
    insert into public.growth_simulation_revisions (organization_id, simulation_id, revision, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, created_by)
      select organization_id, id, revision, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, v_user
      from public.growth_simulations where id = v_id;
  exception when check_violation or not_null_violation then raise exception 'QARVON_INVALID_INPUT';
  end;
  return v_id;
end $$;

create or replace function public.duplicate_growth_simulation(p_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role'; v_id uuid;
begin
  insert into public.growth_simulations (organization_id, name, created_by, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, duplicated_from, purpose, company_name, recommendations, revision)
  select organization_id, left('Cópia de ' || name, 120), v_user, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, id, purpose, company_name, recommendations, 1
    from public.growth_simulations where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user)
  returning id into v_id;
  if v_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.growth_simulation_revisions (organization_id, simulation_id, revision, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, created_by)
    select organization_id, id, 1, name, purpose, company_name, recommendations, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot, v_user from public.growth_simulations where id = v_id;
  return v_id;
end $$;

create or replace function public.archive_growth_simulation(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role';
begin
  update public.growth_simulations set archived_at = case when p_archived then now() else null end, updated_at = now()
    where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user);
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

-- Exclusão: só simulação arquivada, sem vínculo com lead, sem cópias derivadas e sem relatório exportado.
create or replace function public.delete_growth_simulation(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role'; v_s public.growth_simulations;
begin
  select * into v_s from public.growth_simulations where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user);
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_s.archived_at is null or v_s.lead_id is not null
     or exists (select 1 from public.growth_simulations c where c.duplicated_from = p_id)
     or exists (select 1 from public.growth_report_exports x where x.simulation_id = p_id) then
    raise exception 'QARVON_HAS_DEPENDENCIES';
  end if;
  delete from public.growth_simulations where id = p_id; -- revisões saem por cascata
end $$;

create or replace function public.record_growth_report_export(p_id uuid, p_revision int)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role';
begin
  if not exists (select 1 from public.growth_simulations where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user)) then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.growth_report_exports (organization_id, simulation_id, revision, exported_by) values (v_org, p_id, p_revision, v_user);
end $$;

do $$ begin
  revoke execute on function public.set_form_campaign_class(uuid, text), public.import_growth_benchmark(uuid, jsonb), public.growth_period_currencies(date, date),
    public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[], text, text, text), public.archive_growth_simulation(uuid, boolean),
    public.delete_growth_simulation(uuid), public.record_growth_report_export(uuid, int), public.upsert_growth_benchmark(uuid, jsonb), public.duplicate_growth_simulation(uuid) from public, anon;
  grant execute on function public.set_form_campaign_class(uuid, text), public.import_growth_benchmark(uuid, jsonb), public.growth_period_currencies(date, date),
    public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[], text, text, text), public.archive_growth_simulation(uuid, boolean),
    public.delete_growth_simulation(uuid), public.record_growth_report_export(uuid, int), public.upsert_growth_benchmark(uuid, jsonb), public.duplicate_growth_simulation(uuid) to authenticated;
end $$;
