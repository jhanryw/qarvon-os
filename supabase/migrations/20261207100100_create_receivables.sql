-- Contas a receber (docs/PRODUCT.md §16) + recebimentos (M9), com suporte
-- a pagamento parcial (pedido explícito do usuário, além do enum de
-- status do spec original — registrado em docs/DECISIONS.md).
--
-- "OVERDUE" do spec original não é um status armazenado aqui: é
-- calculado na consulta (due_date no passado + status ainda não
-- liquidado), porque senão um recebível poderia estar simultaneamente
-- "parcialmente pago" E "vencido" — um enum exclusivo não representa os
-- dois fatos ao mesmo tempo, e não há job/cron para fazer essa transição
-- (CLAUDE.md §7, não aproximar).
create type public.receivable_status as enum ('PENDING', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  contract_id uuid,
  category_id uuid,

  description text not null,
  competence_date date not null,
  due_date date not null,
  amount numeric(14, 2) not null,
  status public.receivable_status not null default 'PENDING',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint receivables_description_not_blank check (length(trim(description)) > 0),
  constraint receivables_amount_positive check (amount > 0),
  constraint receivables_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint receivables_contract_same_organization
    foreign key (contract_id, organization_id)
    references public.contracts (id, organization_id),
  constraint receivables_category_same_organization
    foreign key (category_id, organization_id)
    references public.financial_categories (id, organization_id),

  constraint receivables_id_organization_id_key unique (id, organization_id)
);

create trigger receivables_set_updated_at
  before update on public.receivables
  for each row
  execute function public.set_updated_at();

create index receivables_org_client_idx on public.receivables (organization_id, client_id);
create index receivables_org_status_idx on public.receivables (organization_id, status);
create index receivables_org_due_date_idx on public.receivables (organization_id, due_date);
create index receivables_org_competence_date_idx on public.receivables (organization_id, competence_date);

-- Garante idempotência da geração automática a partir de contratos
-- (lib/finance/mutations.ts:generateReceivablesFromActiveContracts):
-- nunca duplica a mensalidade do mesmo contrato na mesma competência.
create unique index receivables_contract_competence_key
  on public.receivables (contract_id, competence_date)
  where contract_id is not null;

create table public.receivable_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  receivable_id uuid not null,
  financial_account_id uuid not null,

  amount numeric(14, 2) not null,
  paid_at date not null,
  note text,

  created_at timestamptz not null default now(),

  constraint receivable_payments_amount_positive check (amount > 0),
  constraint receivable_payments_receivable_same_organization
    foreign key (receivable_id, organization_id)
    references public.receivables (id, organization_id),
  constraint receivable_payments_account_same_organization
    foreign key (financial_account_id, organization_id)
    references public.financial_accounts (id, organization_id)
);

create index receivable_payments_org_receivable_idx
  on public.receivable_payments (organization_id, receivable_id);
create index receivable_payments_org_paid_at_idx
  on public.receivable_payments (organization_id, paid_at);

alter table public.receivables enable row level security;
alter table public.receivable_payments enable row level security;

create policy receivables_select_own_org
  on public.receivables for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy receivables_insert_own_org
  on public.receivables for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy receivables_update_own_org
  on public.receivables for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy receivable_payments_select_own_org
  on public.receivable_payments for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy receivable_payments_insert_own_org
  on public.receivable_payments for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de UPDATE/DELETE em receivable_payments: um recebimento
-- registrado é um fato de caixa, imutável (CLAUDE.md §6) — corrigir um
-- lançamento errado é registrar um novo (ex.: valor negativo não é
-- suportado agora; estorno fica para quando for pedido).
