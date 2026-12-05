-- Fase 4, item 5: histórico de interações/anotações por lead
-- (docs/PRODUCT.md §8 "Atividades"). Entidade própria, não uma coluna de
-- texto em leads (que só comportaria uma anotação por vez) — cada
-- interação é um registro imutável, igual lead_stage_history.
create type public.lead_activity_type as enum (
  'CALL', 'WHATSAPP', 'MEETING', 'NOTE', 'EMAIL', 'FOLLOW_UP', 'PROPOSAL'
);

create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lead_id uuid not null,

  type public.lead_activity_type not null,
  note text,
  occurred_at timestamptz not null default now(),

  created_by uuid,
  created_at timestamptz not null default now(),

  constraint lead_activities_lead_same_organization
    foreign key (lead_id, organization_id)
    references public.leads (id, organization_id),
  constraint lead_activities_created_by_same_organization
    foreign key (created_by, organization_id)
    references public.profiles (id, organization_id)
);

create index lead_activities_org_lead_occurred_idx
  on public.lead_activities (organization_id, lead_id, occurred_at desc);

alter table public.lead_activities enable row level security;

create policy lead_activities_select_own_org
  on public.lead_activities
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy lead_activities_insert_own_org
  on public.lead_activities
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de UPDATE/DELETE: histórico de interações é auditável,
-- igual lead_stage_history (CLAUDE.md §6) — uma anotação errada se corrige
-- com uma nova entrada, não editando a antiga.
