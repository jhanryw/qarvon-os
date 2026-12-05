-- Corrige a migration anterior (20261205090200): faltava o alvo da FK
-- composta usada por production_task_comments.task_id e
-- production_task_stage_history.task_id (mesmo padrão de
-- clients_id_organization_id_key) — sem isto, criar essas tabelas falha
-- com "there is no unique constraint matching given keys for referenced
-- table production_tasks". Migration própria em vez de editar
-- 20261205090200 porque esta já pode ter sido aplicada (CLAUDE.md §4).
alter table public.production_tasks
  add constraint production_tasks_id_organization_id_key unique (id, organization_id);
