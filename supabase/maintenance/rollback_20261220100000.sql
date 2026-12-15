-- Reverte A2. Recria a policy de DELETE anterior (qualquer usuário da organização; FKs continuam bloqueando).
drop function if exists public.delete_client_permanently(uuid, text);
drop function if exists public.set_client_lifecycle(uuid, text, text, date);
drop function if exists public.client_deletion_impact(uuid);
drop table if exists public.client_lifecycle_events;
alter table public.clients drop constraint if exists clients_ended_requires_churn;
drop index if exists public.clients_org_archived_idx;
alter table public.clients drop column if exists archived_at, drop column if exists archived_by,
  drop column if exists relationship_ended_at, drop column if exists end_reason;
create policy clients_delete_own_org on public.clients for delete to authenticated
  using (organization_id = public.current_profile_organization_id());
