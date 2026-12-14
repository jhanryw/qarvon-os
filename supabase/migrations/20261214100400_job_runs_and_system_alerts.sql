-- B10 — registro estruturado das execuções de jobs.
-- Pré-requisito: falha com mensagem clara em vez de 42883 no meio do script.
do $$ begin
  if to_regprocedure('public.current_profile_role()') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261214100100_role_permissions.sql';
  end if;
end $$;

create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  organization_id uuid references public.organizations (id), -- nulo = execução global (lock)
  correlation_id uuid not null,
  attempt integer not null default 1 check (attempt > 0),
  status text not null check (status in ('RUNNING','SUCCESS','PARTIAL','FAILED')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms bigint,
  processed_count integer,
  error_code text check (error_code ~ '^[A-Z0-9_]{1,64}$')
);
create unique index job_runs_one_global_running
  on public.job_runs (job_name) where status = 'RUNNING' and organization_id is null;
create index job_runs_org_job_idx on public.job_runs (organization_id, job_name, started_at desc);
create index job_runs_correlation_idx on public.job_runs (correlation_id);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from anon, authenticated;
grant select on public.job_runs to authenticated;
-- ADMIN vê apenas as linhas da própria organização; escrita só service_role.
create policy job_runs_select_admin on public.job_runs for select to authenticated
  using (organization_id = public.current_profile_organization_id()
         and public.current_profile_role() = 'ADMIN');

-- B12 — persistência de alertas sem sessão de usuário. Resolve somente os
-- tipos em p_resolve_types (os avaliados com dados válidos).
create or replace function public.record_meta_marketing_alerts_system(
  p_organization_id uuid, p_client_id uuid, p_alerts jsonb, p_resolve_types text[]
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_alert jsonb; v_keys text[] := array[]::text[];
begin
  if not exists (select 1 from public.clients where id = p_client_id and organization_id = p_organization_id) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  for v_alert in select * from jsonb_array_elements(coalesce(p_alerts, '[]'::jsonb)) loop
    v_keys := array_append(v_keys, (v_alert->>'type') || ':' || (v_alert->>'context_key'));
    insert into public.meta_marketing_alerts (organization_id, client_id, type, context_key, severity, message)
    values (p_organization_id, p_client_id, v_alert->>'type', v_alert->>'context_key',
            v_alert->>'severity', v_alert->>'message')
    on conflict (organization_id, client_id, type, context_key) where resolved_at is null
    do update set last_seen_at = now(), severity = excluded.severity, message = excluded.message;
  end loop;
  update public.meta_marketing_alerts set resolved_at = now()
   where organization_id = p_organization_id and client_id = p_client_id and resolved_at is null
     and type = any (p_resolve_types)
     and (type || ':' || context_key) <> all (v_keys);
end $$;
revoke all on function public.record_meta_marketing_alerts_system(uuid, uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.record_meta_marketing_alerts_system(uuid, uuid, jsonb, text[]) to service_role;

-- A página deixou de gravar alertas: a RPC antiga (com sessão) fica sem uso.
revoke execute on function public.record_meta_marketing_alerts(uuid, jsonb) from authenticated;
