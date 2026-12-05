-- Histórico de movimentação no Kanban de produção (CLAUDE.md §6 — mudança
-- de estágio gera histórico, mesmo racional de lead_stage_history). Só
-- escrito por _move_production_task_to_stage_core (próxima migration) —
-- nenhuma policy de INSERT/UPDATE/DELETE para "authenticated".
create table public.production_task_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  task_id uuid not null,
  from_stage_id uuid,
  to_stage_id uuid not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),

  constraint production_task_stage_history_task_same_organization
    foreign key (task_id, organization_id)
    references public.production_tasks (id, organization_id)
);

create index production_task_stage_history_task_id_changed_at_idx
  on public.production_task_stage_history (task_id, changed_at);

alter table public.production_task_stage_history enable row level security;

create policy production_task_stage_history_select_own_org
  on public.production_task_stage_history
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());
