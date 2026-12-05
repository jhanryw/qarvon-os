-- Central do cliente (Fase 8, docs/ROADMAP.md) — registro de reuniões de
-- alinhamento por cliente (feedback, solicitações, decisões, responsável,
-- próximos passos, pendências) e frequência de acompanhamento configurável
-- por cliente, para alertas de acompanhamento atrasado. Sem health score
-- nem previsão de churn por IA (instrução explícita do usuário).

alter table public.clients
  add column follow_up_frequency_days integer;

alter table public.clients
  add constraint clients_follow_up_frequency_days_positive
  check (follow_up_frequency_days is null or follow_up_frequency_days > 0);

create table public.client_alignment_meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  occurred_at timestamptz not null default now(),
  summary text,
  feedback text,
  requests text,
  decisions text,
  responsible_profile_id uuid,
  next_steps text,
  pending_items text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint client_alignment_meetings_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint client_alignment_meetings_responsible_same_organization
    foreign key (responsible_profile_id, organization_id)
    references public.profiles (id, organization_id),
  constraint client_alignment_meetings_created_by_same_organization
    foreign key (created_by, organization_id)
    references public.profiles (id, organization_id)
);

create index client_alignment_meetings_org_client_idx
  on public.client_alignment_meetings (organization_id, client_id, occurred_at desc);

alter table public.client_alignment_meetings enable row level security;

create policy client_alignment_meetings_select_own_org
  on public.client_alignment_meetings for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy client_alignment_meetings_insert_own_org
  on public.client_alignment_meetings for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy client_alignment_meetings_update_own_org
  on public.client_alignment_meetings for update to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());
