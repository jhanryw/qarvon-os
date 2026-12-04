-- Histórico manual de otimizações (docs/specs/03-meta-marketing.md §9):
-- a alteração em si continua sendo feita no Meta Ads Manager — esta
-- tabela só registra o que foi feito e por quê, para consulta futura.
-- Nunca editável para "corrigir" o passado de forma destrutiva: permite
-- UPDATE (ex.: completar "observações posteriores" depois que o
-- resultado é conhecido), nunca DELETE (CLAUDE.md §6 — mesmo raciocínio
-- de não destruir histórico comercial, aplicado aqui por prudência,
-- ainda que o briefing não classifique isso como financeiro).
create table public.optimization_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  -- Campanha específica (quando a otimização foi nesse nível) — nula
  -- quando a alteração foi em nível de conta/conjunto/anúncio sem um
  -- registro de campanha próprio a apontar (texto livre já descreve o
  -- alvo nesse caso).
  campaign_id uuid,
  responsible_profile_id uuid not null references public.profiles (id),

  occurred_at date not null,
  change_description text not null,
  reason text,
  expected_result text,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint optimization_logs_change_description_not_blank
    check (length(trim(change_description)) > 0),

  constraint optimization_logs_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint optimization_logs_campaign_same_organization
    foreign key (campaign_id, organization_id)
    references public.campaigns (id, organization_id)
);

create trigger optimization_logs_set_updated_at
  before update on public.optimization_logs
  for each row
  execute function public.set_updated_at();

create index optimization_logs_organization_id_client_id_idx
  on public.optimization_logs (organization_id, client_id, occurred_at desc);

alter table public.optimization_logs enable row level security;

create policy optimization_logs_select_own_org
  on public.optimization_logs
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy optimization_logs_insert_own_org
  on public.optimization_logs
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy optimization_logs_update_own_org
  on public.optimization_logs
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());
