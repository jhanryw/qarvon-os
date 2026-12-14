-- Executive Cockpit (Qarvon): metas executivas e estado dos jobs.
do $$ begin
  if to_regprocedure('public.has_executive_access()') is null or to_regclass('public.job_runs') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261214100100 e 20261214100400';
  end if;
end $$;

create table public.executive_goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  metric_key text not null check (metric_key in
    ('MRR','RECEIVED_REVENUE','CASH','NEW_CONTRACTS','LEADS','OPERATING_RESULT')),
  target numeric(14,2) not null check (target > 0),
  owner_profile_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint executive_goals_period check (ends_on >= starts_on),
  constraint executive_goals_owner_same_organization
    foreign key (owner_profile_id, organization_id) references public.profiles (id, organization_id)
);
create index executive_goals_org_idx on public.executive_goals (organization_id, ends_on);
alter table public.executive_goals enable row level security;
revoke all on public.executive_goals from anon, authenticated;
-- sem delete: meta é arquivada, o histórico permanece
grant select, insert on public.executive_goals to authenticated;
grant update (archived_at) on public.executive_goals to authenticated;
create policy executive_goals_executive_only on public.executive_goals
  for all to authenticated
  using (public.has_executive_access() and organization_id = public.current_profile_organization_id())
  with check (public.has_executive_access() and organization_id = public.current_profile_organization_id());

create or replace function public.cockpit_job_status()
returns table (job_name text, last_started_at timestamptz, last_status text,
               last_success_at timestamptz, last_error_code text)
language sql stable security definer set search_path = public
as $$
  with runs as (
    select g.job_name, g.started_at,
           coalesce(o.status, g.status) as status,
           case when o.id is not null then o.error_code else g.error_code end as error_code
      from public.job_runs g
      left join public.job_runs o
        on o.job_name = g.job_name and o.correlation_id = g.correlation_id and o.attempt = g.attempt
       and o.organization_id = public.current_profile_organization_id()
     where g.organization_id is null and public.has_executive_access()
  )
  select r.job_name,
         max(r.started_at),
         (array_agg(r.status order by r.started_at desc))[1],
         max(r.started_at) filter (where r.status = 'SUCCESS'),
         (array_agg(r.error_code order by r.started_at desc))[1]
    from runs r group by r.job_name
$$;
revoke all on function public.cockpit_job_status() from public, anon;
grant execute on function public.cockpit_job_status() to authenticated;
