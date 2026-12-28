-- Diagnóstico comercial e propostas (deal) por lead. Aditiva: uma tabela e uma RPC.
-- Registros são versionados e imutáveis (sem grant de UPDATE/DELETE); mudar é criar versão.
-- DEAL contém custos e margem internos: só ADMIN lê e grava.
-- Exclusão do lead (rotina controlada) leva os registros junto por cascade.

create table public.commercial_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lead_id uuid not null,
  kind text not null check (kind in ('DIAGNOSIS', 'DEAL')),
  version integer not null check (version > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 100000),
  engine_version text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (lead_id, organization_id) references public.leads (id, organization_id) on delete cascade,
  unique (lead_id, kind, version)
);
create index commercial_records_org_lead on public.commercial_records (organization_id, lead_id, kind, version desc);

alter table public.commercial_records enable row level security;
revoke all on public.commercial_records from anon, authenticated;
grant select on public.commercial_records to authenticated;

create policy commercial_records_read on public.commercial_records for select to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and (public.current_profile_role() = 'ADMIN' or (public.current_profile_role() = 'SALES' and kind = 'DIAGNOSIS'))
  );

create or replace function public.save_commercial_record(p_lead_id uuid, p_kind text, p_data jsonb, p_engine_version text)
returns public.commercial_records language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_role public.user_role := public.current_profile_role();
  v_row public.commercial_records;
begin
  if v_org is null or v_role is null
     or not (v_role = 'ADMIN' or (v_role = 'SALES' and p_kind = 'DIAGNOSIS')) then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  -- trava o lead: serializa a numeração de versões
  perform 1 from public.leads where id = p_lead_id and organization_id = v_org for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.commercial_records (organization_id, lead_id, kind, version, data, engine_version, created_by)
  select v_org, p_lead_id, p_kind, coalesce(max(r.version), 0) + 1, p_data, p_engine_version, auth.uid()
    from public.commercial_records r where r.lead_id = p_lead_id and r.kind = p_kind
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.save_commercial_record(uuid, text, jsonb, text) from public, anon;
grant execute on function public.save_commercial_record(uuid, text, jsonb, text) to authenticated;
