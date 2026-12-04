-- Catálogo de serviços oferecidos pela agência (docs/specs/02-clients.md).
-- Tabela seedada, não enum: ao contrário de client_status/billing_type
-- (semântica fixa do produto), a lista de serviços é configuração de
-- negócio que pode crescer sem migration de schema (docs/DECISIONS.md).
create table public.service_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_types_name_not_blank check (length(trim(name)) > 0),
  -- Alvo da FK composta em client_services.service_type_id.
  constraint service_types_id_organization_id_key unique (id, organization_id),
  constraint service_types_organization_id_name_key unique (organization_id, name)
);

create trigger service_types_set_updated_at
  before update on public.service_types
  for each row
  execute function public.set_updated_at();
