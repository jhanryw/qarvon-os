-- Fase 4, item 7: registro de propostas, serviços negociados e valores.
-- Entidade própria (não leads.estimated_value, que é só uma estimativa
-- pré-proposta): uma proposta é um registro versionado e auditável — um
-- lead pode receber mais de uma ao longo da negociação, e nenhuma é
-- destruída (CLAUDE.md §6), só superada por status.
create type public.proposal_status as enum ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED');

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lead_id uuid not null,

  title text not null,
  status public.proposal_status not null default 'DRAFT',
  total_value numeric(14, 2) not null default 0,
  note text,

  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint proposals_total_value_non_negative check (total_value >= 0),
  constraint proposals_lead_same_organization
    foreign key (lead_id, organization_id)
    references public.leads (id, organization_id),
  constraint proposals_created_by_same_organization
    foreign key (created_by, organization_id)
    references public.profiles (id, organization_id),

  constraint proposals_id_organization_id_key unique (id, organization_id)
);

create trigger proposals_set_updated_at
  before update on public.proposals
  for each row
  execute function public.set_updated_at();

create index proposals_org_lead_idx
  on public.proposals (organization_id, lead_id);

-- Itens da proposta: serviço negociado + valor. Separado de proposals
-- porque uma proposta normalmente cobre mais de um serviço (mesmo
-- raciocínio de client_services ser uma tabela própria, não colunas soltas
-- em clients).
create table public.proposal_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  proposal_id uuid not null,
  service_type_id uuid not null,

  description text,
  amount numeric(14, 2) not null,

  created_at timestamptz not null default now(),

  constraint proposal_items_amount_non_negative check (amount >= 0),
  constraint proposal_items_proposal_same_organization
    foreign key (proposal_id, organization_id)
    references public.proposals (id, organization_id),
  constraint proposal_items_service_type_same_organization
    foreign key (service_type_id, organization_id)
    references public.service_types (id, organization_id)
);

create index proposal_items_org_proposal_idx
  on public.proposal_items (organization_id, proposal_id);

alter table public.proposals enable row level security;
alter table public.proposal_items enable row level security;

create policy proposals_select_own_org
  on public.proposals
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy proposals_insert_own_org
  on public.proposals
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy proposals_update_own_org
  on public.proposals
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy proposal_items_select_own_org
  on public.proposal_items
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy proposal_items_insert_own_org
  on public.proposal_items
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de UPDATE/DELETE em proposal_items: corrigir uma proposta
-- enviada é criar uma nova (mesmo raciocínio de "não editar o que já foi
-- enviado ao cliente"); DRAFT ainda sem envio pode ser recriada via nova
-- proposta — simples o bastante para não precisar de edição de item agora.
