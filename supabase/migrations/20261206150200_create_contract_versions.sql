-- Histórico/versionamento do texto gerado do contrato (docs/specs/06-
-- contracts.md): cada vez que a minuta é (re)gerada em PDF, o texto final
-- (já com os placeholders substituídos) é guardado aqui — nunca
-- sobrescrito (CLAUDE.md §6), mesmo raciocínio de proposals não serem
-- alteradas silenciosamente depois de enviadas. Permite auditar o que foi
-- efetivamente enviado/assinado em cada versão, mesmo se o contrato ou o
-- modelo mudarem depois.
create table public.contract_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  version_number integer not null,
  rendered_content text not null,
  generated_by uuid,
  created_at timestamptz not null default now(),

  constraint contract_versions_version_number_positive check (version_number > 0),
  constraint contract_versions_contract_same_organization
    foreign key (contract_id, organization_id)
    references public.contracts (id, organization_id),
  constraint contract_versions_generated_by_same_organization
    foreign key (generated_by, organization_id)
    references public.profiles (id, organization_id),
  constraint contract_versions_contract_version_key
    unique (contract_id, version_number)
);

create index contract_versions_org_contract_idx
  on public.contract_versions (organization_id, contract_id);

alter table public.contract_versions enable row level security;

create policy contract_versions_select_own_org
  on public.contract_versions
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_versions_insert_own_org
  on public.contract_versions
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de UPDATE/DELETE: uma versão gerada é um fato histórico
-- imutável, mesmo raciocínio de proposal_items depois de enviada.
