-- Suporte à geração automática de tarefas recorrentes de produção
-- (Etapa 3/continuação da V1). A estrutura de recorrência já existia
-- (recurrence_type, recurrence_source_task_id — migration
-- 20261205090200) mas nunca era usada para gerar a próxima ocorrência:
-- só armazenava a escolha do usuário na UI. Esta migration só adiciona o
-- que falta para gerar com segurança: uma data de referência única por
-- tarefa (para decidir "está na hora da próxima?") e um índice único
-- que impede duas ocorrências geradas para o mesmo período da mesma
-- série, mesmo sob execução concorrente do job.
--
-- Data de referência = coalesce(publish_date, capture_date,
-- production_deadline) — a primeira data presente, nessa ordem de
-- prioridade (publicação é o compromisso mais "externo"/visível; captação
-- e prazo de produção são internos). Documentado como decisão em
-- docs/DECISIONS.md — ajustável se a prioridade real do negócio for
-- outra, sem precisar de migration nova (é só a ordem do coalesce).
alter table public.production_tasks
  add column recurrence_anchor_date date
  generated always as (coalesce(publish_date, capture_date, production_deadline)) stored;

-- Índice único "cheio" (sem WHERE), não parcial — mesmo motivo já
-- documentado em 20261207110100_fix_contract_payable_idempotency_indexes.sql:
-- upsert(..., { onConflict }) do PostgREST gera `ON CONFLICT (colunas)`
-- sem a cláusula WHERE de um índice parcial, e o Postgres rejeita isso
-- (42P10) — um índice parcial aqui faria a geração de tarefas recorrentes
-- repetir o mesmo bug crítico já corrigido para receivables/payables.
-- NULL em recurrence_source_task_id (tarefas raiz, nunca geradas por este
-- mecanismo) nunca colide com outro NULL (comportamento padrão de índice
-- único do Postgres), então tarefas raiz não precisam de exclusão
-- explícita.
create unique index production_tasks_recurrence_source_anchor_key
  on public.production_tasks (recurrence_source_task_id, recurrence_anchor_date);
