-- A2: ciclo de vida do cliente. Encerrar (churn), arquivar, restaurar e excluir
-- definitivamente, só ADMIN, com motivo e trilha. O histórico de encerrados
-- permanece (churn, LTV, permanência). Nenhuma exclusão em cascata.
alter table public.clients
  add column archived_at timestamptz,
  add column archived_by uuid,
  add column relationship_ended_at date,
  add column end_reason text;
alter table public.clients add constraint clients_ended_requires_churn
  check (relationship_ended_at is null or status = 'CHURNED');
create index clients_org_archived_idx on public.clients (organization_id, archived_at);

create table public.client_lifecycle_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null, -- sem FK: sobrevive à exclusão definitiva
  action text not null check (action in ('CLOSED','REOPENED','ARCHIVED','RESTORED','DELETED')),
  reason text not null check (length(trim(reason)) >= 3),
  snapshot jsonb not null default '{}',
  actor_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index client_lifecycle_events_idx on public.client_lifecycle_events (organization_id, client_id, created_at);
alter table public.client_lifecycle_events enable row level security;
revoke all on public.client_lifecycle_events from anon, authenticated;
grant select, insert on public.client_lifecycle_events to authenticated;
create policy client_lifecycle_events_admin on public.client_lifecycle_events for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

-- Exclusão passa a ser exclusiva da rotina abaixo (ADMIN + trilha).
drop policy if exists clients_delete_own_org on public.clients;

-- Dependências reais (todas as FKs que apontam para clients), para exibir antes.
create or replace function public.client_deletion_impact(p_client_id uuid)
returns table (reason text, row_count bigint, blocks boolean)
language plpgsql stable security invoker set search_path = public
as $$
declare r record; v_n bigint;
begin
  for r in
    select c.conrelid::regclass::text as tbl, c.conrelid as relid
    from pg_constraint c
    where c.confrelid = 'public.clients'::regclass and c.contype = 'f'
      and c.conrelid <> 'public.client_classification_history'::regclass -- histórico próprio, em cascata
    order by 1
  loop
    execute format('select count(*) from %s where client_id = $1', r.tbl) into v_n using p_client_id;
    if v_n > 0 then
      reason := replace(r.tbl, 'public.', ''); row_count := v_n;
      blocks := r.tbl <> 'public.client_internal_owners'; -- só atribuição, sem histórico
      return next;
    end if;
  end loop;
end $$;

create or replace function public.set_client_lifecycle(p_client_id uuid, p_action text, p_reason text, p_date date default null)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.finance_entry_admin();
  c public.clients;
begin
  if p_action not in ('CLOSE','REOPEN','ARCHIVE','RESTORE') or p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  select * into c from public.clients where id = p_client_id and organization_id = v_org for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_action = 'CLOSE' then
    if c.status = 'CHURNED' then raise exception 'QARVON_INVALID_INPUT'; end if;
    update public.clients set status = 'CHURNED', relationship_ended_at = coalesce(p_date, current_date), end_reason = p_reason
      where id = c.id;
  elsif p_action = 'REOPEN' then
    if c.status <> 'CHURNED' or c.archived_at is not null then raise exception 'QARVON_INVALID_INPUT'; end if;
    update public.clients set status = 'ACTIVE', relationship_ended_at = null, end_reason = null where id = c.id;
  elsif p_action = 'ARCHIVE' then
    if c.status = 'ACTIVE' or c.archived_at is not null then raise exception 'QARVON_CLIENT_ACTIVE'; end if; -- encerre ou pause antes
    update public.clients set archived_at = now(), archived_by = auth.uid() where id = c.id;
  else
    if c.archived_at is null then raise exception 'QARVON_INVALID_INPUT'; end if;
    update public.clients set archived_at = null, archived_by = null where id = c.id;
  end if;
  insert into public.client_lifecycle_events (organization_id, client_id, action, reason, snapshot)
    values (v_org, c.id, case p_action when 'CLOSE' then 'CLOSED' when 'REOPEN' then 'REOPENED'
      when 'ARCHIVE' then 'ARCHIVED' else 'RESTORED' end, p_reason,
      jsonb_build_object('status', c.status, 'archived_at', c.archived_at, 'ended_at', c.relationship_ended_at));
end $$;

-- SECURITY DEFINER: não há policy de DELETE em clients; só esta rotina exclui.
create or replace function public.delete_client_permanently(p_client_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.finance_entry_admin(); c public.clients;
begin
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'QARVON_INVALID_INPUT'; end if;
  select * into c from public.clients where id = p_client_id and organization_id = v_org for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if exists (select 1 from public.client_deletion_impact(p_client_id) where blocks) then
    raise exception 'QARVON_HAS_DEPENDENCIES';
  end if;
  delete from public.client_internal_owners where client_id = c.id and organization_id = v_org;
  delete from public.clients where id = c.id and organization_id = v_org;
  insert into public.client_lifecycle_events (organization_id, client_id, action, reason, snapshot)
    values (v_org, c.id, 'DELETED', p_reason, to_jsonb(c));
end $$;

revoke all on function public.client_deletion_impact(uuid) from public, anon;
revoke all on function public.set_client_lifecycle(uuid, text, text, date) from public, anon;
revoke all on function public.delete_client_permanently(uuid, text) from public, anon;
grant execute on function public.client_deletion_impact(uuid) to authenticated;
grant execute on function public.set_client_lifecycle(uuid, text, text, date) to authenticated;
grant execute on function public.delete_client_permanently(uuid, text) to authenticated;
