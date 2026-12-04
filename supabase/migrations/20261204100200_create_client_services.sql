-- Serviços contratados por cliente (docs/specs/02-clients.md §2). Entidade
-- relacional, não enum em clients: um cliente pode ter múltiplos serviços
-- com condições diferentes (docs/DECISIONS.md).
create type public.client_service_billing_type as enum ('ONE_TIME', 'RECURRING');

create table public.client_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  service_type_id uuid not null,

  contracting_model text,
  billing_type public.client_service_billing_type not null,
  amount numeric(14, 2) not null,
  recurrence text,
  due_day integer,

  starts_at date,
  ends_at date,

  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint client_services_amount_non_negative check (amount >= 0),
  constraint client_services_due_day_range
    check (due_day is null or (due_day between 1 and 31)),
  constraint client_services_ends_after_starts
    check (ends_at is null or starts_at is null or ends_at >= starts_at),
  -- Periodicidade/vencimento só fazem sentido para cobrança recorrente —
  -- mesmo raciocínio de pipeline_stages.probability travado por stage_type.
  constraint client_services_recurrence_only_if_recurring
    check (billing_type = 'RECURRING' or (recurrence is null and due_day is null)),

  constraint client_services_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint client_services_service_type_same_organization
    foreign key (service_type_id, organization_id)
    references public.service_types (id, organization_id),

  -- Alvo de FK composta para tabelas futuras (ex.: contratos, Fase 6).
  constraint client_services_id_organization_id_key unique (id, organization_id)
);

create trigger client_services_set_updated_at
  before update on public.client_services
  for each row
  execute function public.set_updated_at();

-- Serviços de um cliente (página individual) e navegação condicional por
-- serviço contratado (docs/specs/02-clients.md §3).
create index client_services_organization_id_client_id_idx
  on public.client_services (organization_id, client_id);
