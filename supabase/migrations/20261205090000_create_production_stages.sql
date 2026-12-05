-- Kanban de produção (docs/specs/04-production.md, Fase 3). Etapas
-- globais por organização (não por cliente — "cada cliente tem seu
-- próprio Kanban" no spec significa filtrar as tarefas por cliente,
-- não duplicar a lista de etapas por cliente). Sem CRUD de etapas nesta
-- entrega (só o board + tarefas foi pedido) — seedadas abaixo, editáveis
-- via SQL direto se necessário; CRUD fica pendente para quando pedido
-- (docs/PROGRESS.md).
create table public.production_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  position integer not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint production_stages_name_not_blank check (length(trim(name)) > 0),
  constraint production_stages_organization_id_position_key unique (organization_id, position),
  -- Alvo da FK composta em production_tasks.stage_id e
  -- production_task_stage_history.
  constraint production_stages_id_organization_id_key unique (id, organization_id)
);

create trigger production_stages_set_updated_at
  before update on public.production_stages
  for each row
  execute function public.set_updated_at();

alter table public.production_stages enable row level security;

create policy production_stages_select_own_org
  on public.production_stages
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());
