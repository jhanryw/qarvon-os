-- Comentários da tarefa (docs/specs/04-production.md §2) — sem aprovação
-- externa de conteúdo (aprovação é via WhatsApp manual, fora do sistema);
-- isto é só o histórico interno de observações da equipe. Imutável: sem
-- policy de UPDATE/DELETE, mesmo racional de lead_stage_history.
create table public.production_task_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  task_id uuid not null,
  author_profile_id uuid not null,
  body text not null,
  created_at timestamptz not null default now(),

  constraint production_task_comments_body_not_blank check (length(trim(body)) > 0),

  constraint production_task_comments_task_same_organization
    foreign key (task_id, organization_id)
    references public.production_tasks (id, organization_id),

  constraint production_task_comments_author_same_organization
    foreign key (author_profile_id, organization_id)
    references public.profiles (id, organization_id)
);

create index production_task_comments_task_id_created_at_idx
  on public.production_task_comments (task_id, created_at);

alter table public.production_task_comments enable row level security;

create policy production_task_comments_select_own_org
  on public.production_task_comments
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy production_task_comments_insert_own_org
  on public.production_task_comments
  for insert
  to authenticated
  with check (
    organization_id = public.current_profile_organization_id()
    and author_profile_id = auth.uid()
  );
