-- Isolamento multi-tenant de clients/service_types/client_services/
-- client_internal_owners — mesmo padrão de lead_sources/leads (M1): sem
-- policy de DELETE em nenhuma (desativar via "active"/"status", nunca
-- excluir fisicamente, docs/ARCHITECTURE.md §13).

alter table public.service_types enable row level security;
alter table public.clients enable row level security;
alter table public.client_services enable row level security;
alter table public.client_internal_owners enable row level security;

create policy service_types_select_own_org
  on public.service_types
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy service_types_insert_own_org
  on public.service_types
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy service_types_update_own_org
  on public.service_types
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy clients_select_own_org
  on public.clients
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy clients_insert_own_org
  on public.clients
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy clients_update_own_org
  on public.clients
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy client_services_select_own_org
  on public.client_services
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy client_services_insert_own_org
  on public.client_services
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy client_services_update_own_org
  on public.client_services
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy client_internal_owners_select_own_org
  on public.client_internal_owners
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy client_internal_owners_insert_own_org
  on public.client_internal_owners
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de UPDATE em client_internal_owners: a linha é só o vínculo
-- (client_id, profile_id) — trocar um responsável é remover e adicionar,
-- nunca atualizar uma linha existente. DELETE também não tem policy nesta
-- fase (nenhum fluxo de remover responsável foi pedido ainda); adicionar
-- quando existir.
