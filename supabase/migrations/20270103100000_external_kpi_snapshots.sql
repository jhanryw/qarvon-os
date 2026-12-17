-- Indicadores agregados recebidos de sistemas externos (ERP da Santtorini).
-- Só agregados: sem dados pessoais nem pedidos individuais. Escrita apenas por
-- service_role (job de coleta); leitura só para acesso executivo da organização.
-- Pré-validação (deve ser 0): select count(*) from pg_class where relname in ('external_kpi_snapshots','external_kpi_sync_state');
-- Recuperação: supabase/maintenance/rollback_20270103100000.sql
do $$ begin
  if to_regclass('public.external_kpi_snapshots') is not null or to_regclass('public.external_kpi_sync_state') is not null then
    raise exception 'external_kpi_* já existe; verifique a definição antes de continuar.';
  end if;
end $$;

create table public.external_kpi_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  source text not null check (source ~ '^[a-z0-9_]{1,40}$'),
  snapshot_id text not null check (length(snapshot_id) between 1 and 80),
  generated_at timestamptz not null,
  period_from date not null,
  period_to date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  timezone text not null,
  metrics jsonb not null check (jsonb_typeof(metrics) = 'array'),
  fetched_at timestamptz not null default now(),
  constraint external_kpi_snapshots_period_check check (period_to >= period_from),
  constraint external_kpi_snapshots_unique unique (organization_id, source, snapshot_id)  -- idempotência
);
create index external_kpi_snapshots_latest_idx on public.external_kpi_snapshots (organization_id, source, generated_at desc);

create table public.external_kpi_sync_state (
  organization_id uuid not null references public.organizations (id),
  source text not null check (source ~ '^[a-z0-9_]{1,40}$'),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{1,64}$'),
  primary key (organization_id, source)
);

alter table public.external_kpi_snapshots enable row level security;
alter table public.external_kpi_sync_state enable row level security;
revoke all on public.external_kpi_snapshots, public.external_kpi_sync_state from anon, authenticated;
grant select on public.external_kpi_snapshots, public.external_kpi_sync_state to authenticated;
grant all on public.external_kpi_snapshots, public.external_kpi_sync_state to service_role;

create policy external_kpi_snapshots_exec_read on public.external_kpi_snapshots
  for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy external_kpi_sync_state_exec_read on public.external_kpi_sync_state
  for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
-- Pós-validação: select relname, relrowsecurity from pg_class where relname like 'external_kpi_%';
