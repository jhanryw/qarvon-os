-- C1 — Growth Calculator: biblioteca de benchmarks e simulações com snapshot histórico.
-- Aditiva. Não gera contratos, cobranças nem lançamentos. Sem dados semeados.

create or replace function public._growth_actor(p_admin_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_role text := public.current_profile_role();
begin
  if v_role is null or v_role not in ('ADMIN','SALES') or (p_admin_only and v_role <> 'ADMIN') then raise exception 'QARVON_FORBIDDEN'; end if;
  return jsonb_build_object('org', public.current_profile_organization_id(), 'role', v_role, 'user', auth.uid());
end $$;
revoke execute on function public._growth_actor(boolean) from public, anon, authenticated;

create table public.growth_benchmarks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  niche text not null check (length(trim(niche)) between 1 and 120),
  sub_niche text check (sub_niche is null or length(trim(sub_niche)) between 1 and 120),
  platform text check (platform is null or length(trim(platform)) between 1 and 60),
  region text check (region is null or length(trim(region)) between 1 and 120),
  objective text check (objective is null or length(trim(objective)) between 1 and 120),
  period_start date, period_end date,
  metric text not null check (metric in ('CPL','QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','AVG_TICKET','CONTRIBUTION_MARGIN','CONVERSION_DAYS')),
  value numeric(14,4) not null check (value >= 0),
  metric_definition text not null check (length(trim(metric_definition)) between 1 and 500),
  source_kind text not null check (source_kind in ('MARKET_RESEARCH','OWN_CAMPAIGN','CLIENT_CAMPAIGN','BUSINESS_OWNER','MANUAL_ASSUMPTION')),
  source text not null check (length(trim(source)) between 1 and 300),
  reference_date date not null,
  sample_size integer check (sample_size is null or sample_size > 0),
  confidence text not null check (confidence in ('LOW','MEDIUM','HIGH')),
  is_demo boolean not null default false, -- dado fictício: a interface o identifica
  archived_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint growth_benchmarks_id_org unique (id, organization_id),
  constraint growth_benchmarks_period check (period_end is null or period_start is null or period_end >= period_start),
  constraint growth_benchmarks_rate_range check (metric not in ('QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','CONTRIBUTION_MARGIN') or value <= 1),
  constraint growth_benchmarks_cpl_positive check (metric <> 'CPL' or value > 0)
);
create index growth_benchmarks_lookup on public.growth_benchmarks (organization_id, niche, metric) where archived_at is null;

create table public.growth_simulations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null,
  lead_id uuid,
  niche text, sub_niche text,
  mode text not null check (mode in ('INVESTMENT','TARGET')),
  engine_version text not null,
  scenarios jsonb not null,           -- premissas completas dos 3 cenários
  results jsonb not null,             -- resultados calculados pelo motor
  benchmark_snapshot jsonb not null default '[]'::jsonb, -- cópia dos benchmarks usados (imune a edições futuras)
  duplicated_from uuid references public.growth_simulations(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint growth_simulations_id_org unique (id, organization_id),
  foreign key (lead_id, organization_id) references public.leads (id, organization_id)
);
create index growth_simulations_org on public.growth_simulations (organization_id, updated_at desc);
create index growth_simulations_lead on public.growth_simulations (lead_id) where lead_id is not null;

alter table public.growth_benchmarks enable row level security;
alter table public.growth_simulations enable row level security;
revoke all on public.growth_benchmarks, public.growth_simulations from anon, authenticated;
grant select on public.growth_benchmarks, public.growth_simulations to authenticated;
-- escrita somente pelas RPCs abaixo
create policy growth_benchmarks_read on public.growth_benchmarks for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy growth_simulations_read on public.growth_simulations for select to authenticated
  using (organization_id = public.current_profile_organization_id()
    and (public.current_profile_role() = 'ADMIN' or (public.current_profile_role() = 'SALES' and created_by = auth.uid())));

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

create or replace function public.archive_growth_benchmark(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid;
begin
  update public.growth_benchmarks set archived_at = case when p_archived then now() else null end, updated_at = now() where id = p_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

-- Salva (p_id nulo = nova) ou atualiza uma simulação. O snapshot dos benchmarks é copiado
-- do banco NO MOMENTO DO SALVAMENTO: editar o benchmark depois não altera simulações salvas.
create or replace function public.save_growth_simulation(
  p_id uuid, p_name text, p_lead_id uuid, p_niche text, p_sub_niche text, p_mode text, p_engine_version text,
  p_scenarios jsonb, p_results jsonb, p_benchmark_ids uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(); v_org uuid := (v_a->>'org')::uuid; v_user uuid := (v_a->>'user')::uuid; v_role text := v_a->>'role';
  v_snap jsonb; v_id uuid;
begin
  if p_lead_id is not null and not exists (select 1 from public.leads where id = p_lead_id and organization_id = v_org) then raise exception 'QARVON_NOT_FOUND'; end if;
  -- Referências já gravadas na simulação mantêm o valor ORIGINAL; só as novas são copiadas agora.
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_snap from (
    select e from public.growth_simulations s, jsonb_array_elements(s.benchmark_snapshot) e
      where s.id = p_id and s.organization_id = v_org and (e->>'id')::uuid = any (coalesce(p_benchmark_ids, '{}'))
    union all
    select to_jsonb(b) - 'organization_id' - 'created_by' from public.growth_benchmarks b
      where b.organization_id = v_org and b.id = any (coalesce(p_benchmark_ids, '{}'))
        and not exists (select 1 from public.growth_simulations s2, jsonb_array_elements(s2.benchmark_snapshot) e2
                        where s2.id = p_id and (e2->>'id')::uuid = b.id)
  ) x;
  begin
    if p_id is null then
      insert into public.growth_simulations (organization_id, name, created_by, lead_id, niche, sub_niche, mode, engine_version, scenarios, results, benchmark_snapshot)
      values (v_org, p_name, v_user, p_lead_id, nullif(trim(p_niche),''), nullif(trim(p_sub_niche),''), p_mode, p_engine_version, p_scenarios, p_results, v_snap)
      returning id into v_id;
    else
      update public.growth_simulations set name = p_name, lead_id = p_lead_id, niche = nullif(trim(p_niche),''), sub_niche = nullif(trim(p_sub_niche),''),
        mode = p_mode, engine_version = p_engine_version, scenarios = p_scenarios, results = p_results, benchmark_snapshot = v_snap, updated_at = now()
      where id = p_id and organization_id = v_org and (v_role = 'ADMIN' or created_by = v_user) returning id into v_id;
      if v_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
    end if;
  exception when check_violation or not_null_violation then raise exception 'QARVON_INVALID_INPUT';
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

do $$ begin
  revoke execute on function public.upsert_growth_benchmark(uuid, jsonb), public.archive_growth_benchmark(uuid, boolean),
    public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[]), public.duplicate_growth_simulation(uuid) from public, anon;
  grant execute on function public.upsert_growth_benchmark(uuid, jsonb), public.archive_growth_benchmark(uuid, boolean),
    public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[]), public.duplicate_growth_simulation(uuid) to authenticated;
end $$;
