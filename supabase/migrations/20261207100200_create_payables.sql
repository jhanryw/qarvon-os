-- Contas a pagar (docs/PRODUCT.md §17) + pagamentos, mesmo raciocínio de
-- receivables (status sem OVERDUE armazenado, pagamento parcial
-- suportado). client_id é opcional e serve só para atribuir um custo
-- diretamente a um cliente (rentabilidade por cliente, Fase 7 item 12)
-- — a maioria das despesas (estrutura da agência) não tem cliente.
create type public.payable_status as enum ('PENDING', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

create table public.payables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  supplier_name text not null,
  client_id uuid,
  category_id uuid,
  cost_center_id uuid,
  recurring_expense_template_id uuid,

  description text not null,
  competence_date date not null,
  due_date date not null,
  amount numeric(14, 2) not null,
  status public.payable_status not null default 'PENDING',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint payables_supplier_name_not_blank check (length(trim(supplier_name)) > 0),
  constraint payables_description_not_blank check (length(trim(description)) > 0),
  constraint payables_amount_positive check (amount > 0),
  constraint payables_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint payables_category_same_organization
    foreign key (category_id, organization_id)
    references public.financial_categories (id, organization_id),
  constraint payables_cost_center_same_organization
    foreign key (cost_center_id, organization_id)
    references public.cost_centers (id, organization_id),

  constraint payables_id_organization_id_key unique (id, organization_id)
);

create trigger payables_set_updated_at
  before update on public.payables
  for each row
  execute function public.set_updated_at();

create index payables_org_client_idx on public.payables (organization_id, client_id);
create index payables_org_status_idx on public.payables (organization_id, status);
create index payables_org_due_date_idx on public.payables (organization_id, due_date);
create index payables_org_competence_date_idx on public.payables (organization_id, competence_date);

create table public.payable_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  payable_id uuid not null,
  financial_account_id uuid not null,

  amount numeric(14, 2) not null,
  paid_at date not null,
  note text,

  created_at timestamptz not null default now(),

  constraint payable_payments_amount_positive check (amount > 0),
  constraint payable_payments_payable_same_organization
    foreign key (payable_id, organization_id)
    references public.payables (id, organization_id),
  constraint payable_payments_account_same_organization
    foreign key (financial_account_id, organization_id)
    references public.financial_accounts (id, organization_id)
);

create index payable_payments_org_payable_idx on public.payable_payments (organization_id, payable_id);
create index payable_payments_org_paid_at_idx on public.payable_payments (organization_id, paid_at);

alter table public.payables enable row level security;
alter table public.payable_payments enable row level security;

create policy payables_select_own_org
  on public.payables for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy payables_insert_own_org
  on public.payables for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy payables_update_own_org
  on public.payables for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy payable_payments_select_own_org
  on public.payable_payments for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy payable_payments_insert_own_org
  on public.payable_payments for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Recorrência de despesa (aluguel, SaaS etc., não ligada a um
-- contrato de cliente) — gera payables mensalmente, mesma lógica de
-- idempotência dos contratos.
create table public.recurring_expense_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  supplier_name text not null,
  category_id uuid,
  cost_center_id uuid,
  amount numeric(14, 2) not null,
  due_day integer not null,
  starts_at date not null,
  ends_at date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint recurring_expense_templates_supplier_name_not_blank
    check (length(trim(supplier_name)) > 0),
  constraint recurring_expense_templates_amount_positive check (amount > 0),
  constraint recurring_expense_templates_due_day_range check (due_day between 1 and 31),
  constraint recurring_expense_templates_ends_after_starts
    check (ends_at is null or ends_at >= starts_at),
  constraint recurring_expense_templates_category_same_organization
    foreign key (category_id, organization_id)
    references public.financial_categories (id, organization_id),
  constraint recurring_expense_templates_cost_center_same_organization
    foreign key (cost_center_id, organization_id)
    references public.cost_centers (id, organization_id),
  constraint recurring_expense_templates_id_organization_id_key unique (id, organization_id)
);

create trigger recurring_expense_templates_set_updated_at
  before update on public.recurring_expense_templates
  for each row
  execute function public.set_updated_at();

alter table public.payables
  add constraint payables_recurring_template_same_organization
  foreign key (recurring_expense_template_id, organization_id)
  references public.recurring_expense_templates (id, organization_id);

create unique index payables_recurring_template_competence_key
  on public.payables (recurring_expense_template_id, competence_date)
  where recurring_expense_template_id is not null;

alter table public.recurring_expense_templates enable row level security;

create policy recurring_expense_templates_select_own_org
  on public.recurring_expense_templates for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy recurring_expense_templates_insert_own_org
  on public.recurring_expense_templates for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy recurring_expense_templates_update_own_org
  on public.recurring_expense_templates for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());
