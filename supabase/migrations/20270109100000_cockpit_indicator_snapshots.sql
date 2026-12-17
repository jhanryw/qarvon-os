-- Histórico dos indicadores internos do cockpit: uma fotografia por (dia, período, indicador).
-- Guarda valor (nulo = sem dado, nunca zero), estado de confiabilidade, fonte e definição
-- do momento — assim a tendência não muda quando a regra de cálculo mudar depois.
-- Escrita pelo próprio executivo ao abrir o cockpit (idempotente); leitura só executivo.
-- Pré-validação: select to_regclass('public.cockpit_indicator_snapshots');  -- nulo; has_executive_access() deve existir.
-- Recuperação: supabase/maintenance/rollback_20270109100000.sql
do $$ begin
  if to_regclass('public.cockpit_indicator_snapshots') is not null then raise exception 'cockpit_indicator_snapshots já existe.'; end if;
  if to_regprocedure('public.has_executive_access()') is null then raise exception 'has_executive_access() ausente (migrations do cockpit).'; end if;
end $$;

create table public.cockpit_indicator_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  snapshot_date date not null,
  period_key text not null check (length(period_key) <= 40),
  indicator_key text not null check (length(indicator_key) <= 80),
  label text not null,
  value numeric,                       -- nulo = sem dado confiável
  unit text not null check (unit in ('money','count','percent')),
  status text not null check (status in ('OK','PARTIAL','STALE','UNAVAILABLE')),
  source text,
  definition text,
  created_at timestamptz not null default now(),
  constraint cockpit_snapshots_unique unique (organization_id, snapshot_date, period_key, indicator_key)
);
create index cockpit_snapshots_lookup on public.cockpit_indicator_snapshots (organization_id, indicator_key, snapshot_date desc);
alter table public.cockpit_indicator_snapshots enable row level security;
revoke all on public.cockpit_indicator_snapshots from anon, authenticated;
grant select, insert, update on public.cockpit_indicator_snapshots to authenticated;
grant all on public.cockpit_indicator_snapshots to service_role;
create policy cockpit_snapshots_select on public.cockpit_indicator_snapshots for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy cockpit_snapshots_insert on public.cockpit_indicator_snapshots for insert to authenticated
  with check (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy cockpit_snapshots_update on public.cockpit_indicator_snapshots for update to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access())
  with check (organization_id = public.current_profile_organization_id() and public.has_executive_access());
-- Pós-validação: select count(*) from public.cockpit_indicator_snapshots;  -- 0 até o primeiro acesso ao cockpit
