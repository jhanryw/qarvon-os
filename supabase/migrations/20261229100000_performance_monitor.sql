-- Performance Monitor: parâmetros, modelos de performance por cliente, vínculo campanha↔modelo e relatórios diários.
-- Aditiva. Reutiliza clients, ad_accounts, campaigns, growth_niches, growth_benchmarks e meta_marketing_alerts.

alter table public.growth_niches add constraint growth_niches_id_org unique (id, organization_id);

create table public.performance_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  tolerance_pct numeric(5,2) not null default 10 check (tolerance_pct >= 0),
  critical_pct numeric(5,2) not null default 30,
  min_conversations integer not null default 10 check (min_conversations > 0),
  min_leads integer not null default 10 check (min_leads > 0),
  min_purchases integer not null default 5 check (min_purchases > 0),
  no_result_spend numeric(14,2) not null default 50 check (no_result_spend > 0),
  max_data_age_hours integer not null default 24 check (max_data_age_hours between 1 and 168),
  report_time time not null default '08:00',
  min_accounts_own_benchmark integer not null default 3 check (min_accounts_own_benchmark >= 3),
  updated_at timestamptz not null default now(),
  constraint performance_settings_bands check (critical_pct > tolerance_pct)
);

create table public.performance_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  ad_account_id uuid,
  label text not null check (length(trim(label)) between 1 and 120),
  result_kind text not null check (result_kind in ('CONVERSATIONS','LEADS','PURCHASES')),
  niche_id uuid,
  sub_niches text[] not null default '{}',
  business_model text check (business_model is null or length(business_model) <= 80),
  objective text check (objective is null or length(objective) <= 120),
  region text check (region is null or length(region) <= 120),
  benchmark_id uuid,
  goal_cost numeric(14,2) check (goal_cost is null or goal_cost > 0),
  goal_roas numeric(8,2) check (goal_roas is null or goal_roas > 0),
  goal_source text check (goal_source is null or goal_source in ('CONTRACT','CUSTOM')),
  tolerance_pct numeric(5,2) check (tolerance_pct is null or tolerance_pct >= 0),
  critical_pct numeric(5,2) check (critical_pct is null or critical_pct > 0),
  min_results integer check (min_results is null or min_results > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (client_id, organization_id) references public.clients (id, organization_id) on delete cascade,
  foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id),
  foreign key (niche_id, organization_id) references public.growth_niches (id, organization_id),
  foreign key (benchmark_id, organization_id) references public.growth_benchmarks (id, organization_id),
  constraint performance_profiles_bands check (critical_pct is null or tolerance_pct is null or critical_pct > tolerance_pct)
);
create index performance_profiles_client on public.performance_profiles (organization_id, client_id);

create table public.performance_campaign_links (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  campaign_id uuid not null,
  profile_id uuid not null,
  primary key (organization_id, campaign_id),
  foreign key (campaign_id, organization_id) references public.campaigns (id, organization_id) on delete cascade,
  foreign key (profile_id, organization_id) references public.performance_profiles (id, organization_id) on delete cascade
);

-- conta e campanha precisam ser do mesmo cliente do modelo
create or replace function public._performance_check_owner() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'performance_profiles' then
    if new.ad_account_id is not null and not exists (select 1 from public.ad_accounts a
        where a.id = new.ad_account_id and a.organization_id = new.organization_id and a.client_id = new.client_id) then
      raise exception 'QARVON_INVALID_INPUT';
    end if;
  elsif not exists (select 1 from public.campaigns c
      join public.ad_accounts a on a.id = c.ad_account_id and a.organization_id = c.organization_id
      join public.performance_profiles p on p.id = new.profile_id and p.organization_id = new.organization_id
      where c.id = new.campaign_id and c.organization_id = new.organization_id and a.client_id = p.client_id
        and (p.ad_account_id is null or p.ad_account_id = a.id)) then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  return new;
end $$;
revoke execute on function public._performance_check_owner() from public, anon, authenticated;
create trigger performance_profiles_owner before insert or update on public.performance_profiles for each row execute function public._performance_check_owner();
create trigger performance_links_owner before insert or update on public.performance_campaign_links for each row execute function public._performance_check_owner();

-- relatórios são imutáveis: cada nova geração é uma revisão
create table public.performance_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  report_date date not null,
  revision integer not null check (revision >= 1),
  status text not null check (status in ('COMPLETE','INCOMPLETE')),
  reevaluation boolean not null default false,
  data jsonb not null,
  generated_at timestamptz not null default now(),
  unique (organization_id, report_date, revision)
);

alter table public.performance_settings enable row level security;
alter table public.performance_profiles enable row level security;
alter table public.performance_campaign_links enable row level security;
alter table public.performance_reports enable row level security;
revoke all on public.performance_settings, public.performance_profiles, public.performance_campaign_links, public.performance_reports from anon, authenticated;
grant select, insert, update on public.performance_settings to authenticated;
grant select, insert, update, delete on public.performance_profiles, public.performance_campaign_links to authenticated;
grant select, insert on public.performance_reports to authenticated;
grant all on public.performance_settings, public.performance_profiles, public.performance_campaign_links, public.performance_reports to service_role;

create policy performance_settings_read on public.performance_settings for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy performance_settings_insert on public.performance_settings for insert to authenticated
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy performance_settings_update on public.performance_settings for update to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy performance_profiles_all on public.performance_profiles for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'))
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy performance_links_all on public.performance_campaign_links for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'))
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy performance_reports_read on public.performance_reports for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy performance_reports_reevaluate on public.performance_reports for insert to authenticated
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN' and reevaluation);
