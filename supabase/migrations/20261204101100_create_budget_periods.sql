-- Controle de verba (docs/specs/03-meta-marketing.md §5,
-- docs/DATABASE.md §"Fase 2"). Verba não é obrigatoriamente mensal —
-- período personalizado por cliente. Investimento realizado é sempre
-- derivado de ad_metrics_daily.spend no intervalo do período (nunca uma
-- coluna própria aqui) para não duplicar dado nem permitir que fique
-- dessincronizado da fonte real.
create table public.budget_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,

  starts_at date not null,
  ends_at date not null,
  -- Moeda do período, sempre derivada (nunca informada livremente pelo
  -- client) das contas de anúncio vinculadas — todas precisam ter a
  -- MESMA moeda, ou somar planned_amount/extra_adjustments e o spend
  -- agregado das contas misturaria valores de moedas diferentes como se
  -- fossem o mesmo número (auditoria — docs/DECISIONS.md, tratamento de
  -- moedas). Validado em create_budget_period (20261204110200).
  currency text not null default 'BRL',
  planned_amount numeric(14, 2) not null,
  extra_adjustments numeric(14, 2) not null default 0,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'CLOSED')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint budget_periods_ends_after_starts check (ends_at >= starts_at),
  constraint budget_periods_planned_amount_non_negative check (planned_amount >= 0),

  constraint budget_periods_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),

  constraint budget_periods_id_organization_id_key unique (id, organization_id)
);

create trigger budget_periods_set_updated_at
  before update on public.budget_periods
  for each row
  execute function public.set_updated_at();

create index budget_periods_organization_id_client_id_idx
  on public.budget_periods (organization_id, client_id);

-- N:N período ↔ conta de anúncio (um período pode cobrir uma ou mais
-- contas do mesmo cliente).
create table public.budget_period_accounts (
  budget_period_id uuid not null,
  organization_id uuid not null,
  ad_account_id uuid not null,
  created_at timestamptz not null default now(),

  primary key (budget_period_id, ad_account_id),

  constraint budget_period_accounts_period_same_organization
    foreign key (budget_period_id, organization_id)
    references public.budget_periods (id, organization_id),
  constraint budget_period_accounts_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id)
);

-- Nota (docs/DECISIONS.md): a prevenção de sobreposição de período para a
-- mesma conta (docs/DATABASE.md §"Fase 2" — "é erro de cadastro, não um
-- caso a tratar silenciosamente") não está implementada como constraint
-- de banco nesta migration, porque exigiria denormalizar as datas do
-- período nesta tabela de junção ou um trigger dedicado — não construído
-- nesta sessão, sem fluxo de cadastro de budget_periods ainda (só a
-- fundação de cálculo). Validar na camada de aplicação quando o
-- CRUD de budget_periods for implementado.
create index budget_period_accounts_ad_account_id_idx
  on public.budget_period_accounts (ad_account_id);
