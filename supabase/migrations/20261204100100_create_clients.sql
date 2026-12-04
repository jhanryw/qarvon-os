-- Cliente como entidade central do sistema (docs/VISION.md §2,
-- docs/specs/02-clients.md). Campos conforme docs/DATABASE.md §"Fase 1".
create type public.client_status as enum ('ACTIVE', 'PAUSED', 'CHURNED');

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),

  -- Cadastro rápido: só trade_name é obrigatório (docs/VISION.md §4 —
  -- não exigir muitos campos para cadastrar).
  trade_name text not null,
  legal_name text,
  tax_id text,
  segment text,

  address text,
  whatsapp text,
  email text,
  instagram text,
  website text,

  status public.client_status not null default 'ACTIVE',
  relationship_started_at date,

  -- Links do Google Drive — nunca armazenamos mídia, só a referência
  -- (docs/ARCHITECTURE.md §18.1).
  drive_links text[] not null default '{}',

  briefing text,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint clients_trade_name_not_blank check (length(trim(trade_name)) > 0),
  constraint clients_email_format check (email is null or position('@' in email) > 0),

  -- Alvo da FK composta em client_internal_owners, client_services e
  -- futuras tabelas (contas de anúncio, contratos) — docs/DATABASE.md.
  constraint clients_id_organization_id_key unique (id, organization_id)
);

create trigger clients_set_updated_at
  before update on public.clients
  for each row
  execute function public.set_updated_at();

-- Listagem paginada, mais recente primeiro, por organização.
create index clients_organization_id_created_at_idx
  on public.clients (organization_id, created_at desc);

-- Filtro por status (ex.: "clientes ativos").
create index clients_organization_id_status_idx
  on public.clients (organization_id, status);

create table public.client_internal_owners (
  client_id uuid not null,
  organization_id uuid not null,
  profile_id uuid not null,
  created_at timestamptz not null default now(),

  primary key (client_id, profile_id),

  constraint client_internal_owners_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint client_internal_owners_profile_same_organization
    foreign key (profile_id, organization_id)
    references public.profiles (id, organization_id)
);
