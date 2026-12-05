-- Fase 7 (Financeiro, docs/specs/08-finance.md, docs/PRODUCT.md §14-19).
-- Estrutura base: contas financeiras, categorias (usadas também pela DRE
-- gerencial, §19) e centros de custo (§14/§17).

create type public.financial_account_type as enum ('BANK', 'CASH', 'DIGITAL_WALLET');

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  type public.financial_account_type not null,
  initial_balance numeric(14, 2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint financial_accounts_name_not_blank check (length(trim(name)) > 0),
  constraint financial_accounts_organization_id_name_key unique (organization_id, name),
  constraint financial_accounts_id_organization_id_key unique (id, organization_id)
);

create trigger financial_accounts_set_updated_at
  before update on public.financial_accounts
  for each row
  execute function public.set_updated_at();

-- kind define se a categoria é usada em receivables (REVENUE) ou
-- payables (EXPENSE); dre_group implementa a estrutura da DRE gerencial
-- de docs/PRODUCT.md §19 (Receita Bruta/Deduções do lado da receita,
-- Custos Diretos/Despesas Operacionais do lado da despesa) — "estrutura
-- configurável por categorias financeiras", exatamente como pedido.
create type public.financial_category_kind as enum ('REVENUE', 'EXPENSE');
create type public.financial_category_dre_group as enum (
  'GROSS_REVENUE',
  'DEDUCTION',
  'DIRECT_COST',
  'OPERATING_EXPENSE'
);

create table public.financial_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  kind public.financial_category_kind not null,
  dre_group public.financial_category_dre_group not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint financial_categories_name_not_blank check (length(trim(name)) > 0),
  -- REVENUE só pode usar os grupos do lado da receita, EXPENSE só os do
  -- lado da despesa — nunca uma categoria de despesa compondo "Receita
  -- Bruta", por exemplo.
  constraint financial_categories_dre_group_matches_kind check (
    (kind = 'REVENUE' and dre_group in ('GROSS_REVENUE', 'DEDUCTION'))
    or (kind = 'EXPENSE' and dre_group in ('DIRECT_COST', 'OPERATING_EXPENSE'))
  ),
  constraint financial_categories_organization_id_name_key unique (organization_id, name),
  constraint financial_categories_id_organization_id_key unique (id, organization_id)
);

create trigger financial_categories_set_updated_at
  before update on public.financial_categories
  for each row
  execute function public.set_updated_at();

create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint cost_centers_name_not_blank check (length(trim(name)) > 0),
  constraint cost_centers_organization_id_name_key unique (organization_id, name),
  constraint cost_centers_id_organization_id_key unique (id, organization_id)
);

create trigger cost_centers_set_updated_at
  before update on public.cost_centers
  for each row
  execute function public.set_updated_at();

alter table public.financial_accounts enable row level security;
alter table public.financial_categories enable row level security;
alter table public.cost_centers enable row level security;

create policy financial_accounts_select_own_org
  on public.financial_accounts for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy financial_accounts_insert_own_org
  on public.financial_accounts for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy financial_accounts_update_own_org
  on public.financial_accounts for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy financial_categories_select_own_org
  on public.financial_categories for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy financial_categories_insert_own_org
  on public.financial_categories for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy financial_categories_update_own_org
  on public.financial_categories for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy cost_centers_select_own_org
  on public.cost_centers for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy cost_centers_insert_own_org
  on public.cost_centers for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy cost_centers_update_own_org
  on public.cost_centers for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());
