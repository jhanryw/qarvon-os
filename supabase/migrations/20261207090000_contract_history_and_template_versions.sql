-- Fase 6, funcionalidades complementares: histórico de status do
-- contrato (inclui o motivo de encerramento/rescisão), renovação como
-- novo contrato vinculado ao anterior, e versionamento do próprio
-- modelo (preservar a redação anterior de uma cláusula quando o modelo
-- é editado — nunca afeta contract_versions já geradas, que são
-- snapshots imutáveis independentes do modelo).

alter table public.contracts
  add column terminated_reason text,
  add column renewed_from_contract_id uuid;

alter table public.contracts
  add constraint contracts_renewed_from_same_organization
  foreign key (renewed_from_contract_id, organization_id)
  references public.contracts (id, organization_id);

-- Histórico de transição de status — cada linha é um fato imutável
-- (CLAUDE.md §6), nunca editado/removido depois de criado. A UI grava
-- aqui tanto a ativação quanto o encerramento/rescisão (com o motivo).
create table public.contract_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  from_status public.contract_status not null,
  to_status public.contract_status not null,
  note text,
  changed_by uuid,
  created_at timestamptz not null default now(),

  constraint contract_status_history_contract_same_organization
    foreign key (contract_id, organization_id)
    references public.contracts (id, organization_id),
  constraint contract_status_history_changed_by_same_organization
    foreign key (changed_by, organization_id)
    references public.profiles (id, organization_id)
);

create index contract_status_history_org_contract_idx
  on public.contract_status_history (organization_id, contract_id);

-- Snapshot do conjunto de cláusulas do modelo a cada edição salva — só
-- histórico/auditoria (o modelo "vivo" continua em
-- contract_template_sections; editar o modelo nunca reescreve uma
-- contract_versions já gerada, que é independente).
create table public.contract_template_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  template_id uuid not null,
  version_number integer not null,
  sections_snapshot jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),

  constraint contract_template_versions_version_number_positive check (version_number > 0),
  constraint contract_template_versions_template_same_organization
    foreign key (template_id, organization_id)
    references public.contract_templates (id, organization_id),
  constraint contract_template_versions_created_by_same_organization
    foreign key (created_by, organization_id)
    references public.profiles (id, organization_id),
  constraint contract_template_versions_template_version_key
    unique (template_id, version_number)
);

create index contract_template_versions_org_template_idx
  on public.contract_template_versions (organization_id, template_id);

alter table public.contract_status_history enable row level security;
alter table public.contract_template_versions enable row level security;

create policy contract_status_history_select_own_org
  on public.contract_status_history
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_status_history_insert_own_org
  on public.contract_status_history
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy contract_template_versions_select_own_org
  on public.contract_template_versions
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_template_versions_insert_own_org
  on public.contract_template_versions
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());
