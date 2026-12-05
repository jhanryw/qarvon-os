-- "Exclusão" de tarefa = arquivamento (nunca hard delete — CLAUDE.md §6 e
-- docs/ARCHITECTURE.md §13, mesmo padrão de clients/leads; além disso
-- production_task_comments/_stage_history referenciam a tarefa, um DELETE
-- quebraria essa auditoria). archived_at null = visível no Kanban/
-- calendário/consolidado; preenchido = some das visões normais, mas
-- permanece consultável.
alter table public.production_tasks
  add column archived_at timestamptz;

create index production_tasks_organization_id_archived_at_idx
  on public.production_tasks (organization_id, archived_at);
