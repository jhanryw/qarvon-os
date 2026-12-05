-- Fase 6 (Contratos): contrato formal vinculado a um cliente, gerado a
-- partir de um modelo (contract_templates) com os dados variáveis
-- preenchidos. DRAFT é a minuta (ainda editável); ACTIVE é o contrato em
-- vigor (assinatura é manual/externa — Autentique fora de escopo, só a
-- referência do arquivo assinado é guardada); EXPIRED/TERMINATED são
-- estados finais, nunca revertidos para DRAFT (histórico preservado,
-- CLAUDE.md §6, mesmo raciocínio de proposals).
create type public.contract_status as enum ('DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED');

-- Reaproveita client_services.billing_type (ONE_TIME/RECURRING) em vez de
-- um enum próprio — mesmo conceito de negócio (CLAUDE.md §9, evitar
-- duplicação de regra/tipo).
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  proposal_id uuid,
  template_id uuid,

  title text not null,
  status public.contract_status not null default 'DRAFT',
  billing_type public.client_service_billing_type not null,

  -- Dados variáveis do contrato (preenchimento do modelo). Mantidos como
  -- colunas tipadas (não jsonb solto) porque contas-a-receber (Fase
  -- futura) e vencimento/renovação precisam consultá-los diretamente.
  monthly_value numeric(14, 2),
  total_value numeric(14, 2),
  billing_day integer,
  payment_method text,

  starts_at date,
  ends_at date,
  term_months integer,
  auto_renew boolean not null default false,
  renewal_notice_days integer,
  termination_notice_days integer,
  termination_fee_percent numeric(5, 2),

  signed_file_url text,
  signed_at timestamptz,

  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint contracts_title_not_blank check (length(trim(title)) > 0),
  constraint contracts_monthly_value_non_negative
    check (monthly_value is null or monthly_value >= 0),
  constraint contracts_total_value_non_negative
    check (total_value is null or total_value >= 0),
  constraint contracts_billing_day_range
    check (billing_day is null or (billing_day between 1 and 31)),
  constraint contracts_term_months_positive
    check (term_months is null or term_months > 0),
  constraint contracts_ends_after_starts
    check (ends_at is null or starts_at is null or ends_at >= starts_at),
  -- Recorrência só faz sentido para RECURRING — mesmo raciocínio de
  -- client_services_recurrence_only_if_recurring.
  constraint contracts_recurring_fields_only_if_recurring
    check (
      billing_type = 'RECURRING'
      or (monthly_value is null and billing_day is null)
    ),

  constraint contracts_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint contracts_proposal_same_organization
    foreign key (proposal_id, organization_id)
    references public.proposals (id, organization_id),
  constraint contracts_template_same_organization
    foreign key (template_id, organization_id)
    references public.contract_templates (id, organization_id),
  constraint contracts_created_by_same_organization
    foreign key (created_by, organization_id)
    references public.profiles (id, organization_id),

  -- Alvo de FK composta para contract_versions e para contas-a-receber
  -- (Fase futura).
  constraint contracts_id_organization_id_key unique (id, organization_id)
);

create trigger contracts_set_updated_at
  before update on public.contracts
  for each row
  execute function public.set_updated_at();

create index contracts_org_client_idx
  on public.contracts (organization_id, client_id);

create index contracts_org_status_idx
  on public.contracts (organization_id, status);

-- Vínculo N:N entre contrato e serviços contratados do cliente
-- (client_services) — um contrato normalmente cobre mais de um serviço,
-- mesmo raciocínio de proposal_items/client_services serem tabelas
-- próprias em vez de colunas soltas.
create table public.contract_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  client_service_id uuid not null,
  created_at timestamptz not null default now(),

  constraint contract_services_contract_same_organization
    foreign key (contract_id, organization_id)
    references public.contracts (id, organization_id),
  constraint contract_services_client_service_same_organization
    foreign key (client_service_id, organization_id)
    references public.client_services (id, organization_id),
  constraint contract_services_contract_client_service_key
    unique (contract_id, client_service_id)
);

create index contract_services_org_contract_idx
  on public.contract_services (organization_id, contract_id);

alter table public.contracts enable row level security;
alter table public.contract_services enable row level security;

create policy contracts_select_own_org
  on public.contracts
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contracts_insert_own_org
  on public.contracts
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy contracts_update_own_org
  on public.contracts
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy contract_services_select_own_org
  on public.contract_services
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_services_insert_own_org
  on public.contract_services
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy contract_services_delete_own_org
  on public.contract_services
  for delete
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and exists (
      select 1 from public.contracts
      where contracts.id = contract_services.contract_id
        and contracts.status = 'DRAFT'
    )
  );
