-- Classificação financeira da receita contratual (decisão registrada em
-- docs/DECISIONS.md #43, resolvida por instrução do usuário em
-- 2026-12-05): a categoria financeira padrão é definida por serviço
-- (service_types), com possibilidade de substituição por contrato
-- (contract_services) — nunca inferida pelo nome do serviço.

-- 1) Categorias de receita iniciais, uma por tipo de serviço da agência
-- (além das já criadas manualmente na validação ao vivo). Mesmo padrão
-- idempotente de 20261204100400_seed_service_types.sql.
insert into public.financial_categories (organization_id, name, kind, dre_group)
select id, category_name, 'REVENUE', 'GROSS_REVENUE'
from public.organizations
cross join (
  values
    ('Gestão de tráfego pago'),
    ('Social media'),
    ('Produção audiovisual'),
    ('Design'),
    ('Desenvolvimento e tecnologia'),
    ('Consultoria'),
    ('Outros serviços')
) as seed (category_name)
on conflict (organization_id, name) do nothing;

-- 2) Categoria financeira padrão do serviço (cadastro) — nunca inferida
-- pelo nome, só atribuída explicitamente pelo usuário na tela de
-- configuração de serviços.
alter table public.service_types
  add column default_financial_category_id uuid;

alter table public.service_types
  add constraint service_types_default_category_same_organization
  foreign key (default_financial_category_id, organization_id)
  references public.financial_categories (id, organization_id);

-- 3) Rateio da mensalidade contratual por serviço vinculado ao contrato:
-- allocated_amount é a fatia da mensalidade/valor único atribuída a este
-- serviço (a soma de todas as fatias de um contrato tem de bater com
-- contracts.monthly_value/total_value — validado em lib/contracts, não
-- aqui, pois é uma soma entre linhas); financial_category_id, quando
-- preenchido, substitui a categoria padrão do serviço só para este
-- contrato (ex.: contrato comercializado como "consultoria" em vez do
-- serviço técnico de origem).
alter table public.contract_services
  add column allocated_amount numeric(14, 2) not null default 0,
  add column financial_category_id uuid;

alter table public.contract_services
  add constraint contract_services_allocated_amount_non_negative
  check (allocated_amount >= 0);

alter table public.contract_services
  add constraint contract_services_category_same_organization
  foreign key (financial_category_id, organization_id)
  references public.financial_categories (id, organization_id);

-- 4) Classificação (snapshot) de cada conta a receber gerada por
-- contrato, por categoria — permite ratear uma ÚNICA cobrança ao cliente
-- entre várias categorias financeiras sem gerar múltiplas cobranças
-- (CLAUDE.md §1, instrução do usuário). category_id nulo representa
-- pendência de classificação (nunca omitida da DRE, só não entra em
-- nenhum grupo até ser classificada manualmente). Imutável após gerada
-- (preserva o histórico mesmo que a categoria padrão do serviço ou do
-- contrato mude depois — CLAUDE.md §6) — sem policy de update/delete,
-- mesmo raciocínio de receivable_payments.
create table public.receivable_category_splits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  receivable_id uuid not null,
  category_id uuid,
  amount numeric(14, 2) not null,
  created_at timestamptz not null default now(),

  constraint receivable_category_splits_amount_positive check (amount > 0),
  constraint receivable_category_splits_receivable_same_organization
    foreign key (receivable_id, organization_id)
    references public.receivables (id, organization_id),
  constraint receivable_category_splits_category_same_organization
    foreign key (category_id, organization_id)
    references public.financial_categories (id, organization_id)
);

create index receivable_category_splits_org_receivable_idx
  on public.receivable_category_splits (organization_id, receivable_id);

alter table public.receivable_category_splits enable row level security;

create policy receivable_category_splits_select_own_org
  on public.receivable_category_splits for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy receivable_category_splits_insert_own_org
  on public.receivable_category_splits for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
