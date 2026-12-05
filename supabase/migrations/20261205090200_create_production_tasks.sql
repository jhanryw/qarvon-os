-- Tarefa de produção (docs/specs/04-production.md §2-3): registro único
-- compartilhado pelo Kanban e pelo futuro calendário editorial — mesmos
-- campos descritos no spec. Mídia nunca no Supabase, só links do Google
-- Drive (docs/ARCHITECTURE.md §18.1, mesmo padrão de clients.drive_links).
create type public.production_task_priority as enum ('LOW', 'MEDIUM', 'HIGH');

-- Recorrência simples (docs/specs/04-production.md §4): ao mover uma
-- tarefa recorrente para a última etapa (posição mais alta), uma nova
-- ocorrência é gerada automaticamente com as datas deslocadas — ver
-- _move_production_task_to_stage_core (migration seguinte). NONE = tarefa
-- avulsa, nunca gera a próxima.
create type public.production_task_recurrence as enum ('NONE', 'WEEKLY', 'BIWEEKLY', 'MONTHLY');

create table public.production_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  stage_id uuid not null,
  responsible_profile_id uuid,

  title text not null,
  description text,
  script text,
  content_type text,
  priority public.production_task_priority not null default 'MEDIUM',

  production_deadline date,
  capture_date date,
  publish_date date,

  drive_links text[] not null default '{}',

  recurrence_type public.production_task_recurrence not null default 'NONE',
  -- Aponta sempre para a tarefa original da série (nunca para a anterior
  -- imediata) — permite listar toda a série com um único filtro, sem
  -- percorrer uma cadeia.
  recurrence_source_task_id uuid,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint production_tasks_title_not_blank check (length(trim(title)) > 0),

  constraint production_tasks_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),

  constraint production_tasks_stage_same_organization
    foreign key (stage_id, organization_id)
    references public.production_stages (id, organization_id),

  constraint production_tasks_responsible_same_organization
    foreign key (responsible_profile_id, organization_id)
    references public.profiles (id, organization_id),

  constraint production_tasks_recurrence_source_fkey
    foreign key (recurrence_source_task_id)
    references public.production_tasks (id)
);

create trigger production_tasks_set_updated_at
  before update on public.production_tasks
  for each row
  execute function public.set_updated_at();

-- Board filtra por cliente + ordena por etapa — índice cobre o caso comum
-- ("Kanban de um cliente"); a visão sem filtro (todas as tarefas da
-- organização) é esperada para ter poucas centenas de linhas nesta fase,
-- sem necessidade de índice dedicado ainda (CLAUDE.md §14).
create index production_tasks_organization_id_client_id_idx
  on public.production_tasks (organization_id, client_id);

create index production_tasks_organization_id_stage_id_idx
  on public.production_tasks (organization_id, stage_id);

alter table public.production_tasks enable row level security;

-- Sem policy de DELETE: tarefa concluída/descartada muda de etapa, nunca é
-- excluída (mesmo padrão de leads/clients, docs/ARCHITECTURE.md §13).
create policy production_tasks_select_own_org
  on public.production_tasks
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy production_tasks_insert_own_org
  on public.production_tasks
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy production_tasks_update_own_org
  on public.production_tasks
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());
