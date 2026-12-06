-- Auditoria de performance (fase 2): getAgendaRangeData
-- (lib/scheduling/queries.ts) passou a filtrar production_tasks por
-- capture_date/production_deadline no banco (antes buscava TODA tarefa de
-- produção da organização e filtrava em JavaScript). Sem índice, esse
-- filtro cairia em sequential scan em organizations com muitas tarefas
-- (cenário de referência: 1.000 tarefas) a cada carregamento de agenda.
-- Dois índices simples (um por coluna) em vez de um composto: o filtro é
-- um OR entre as duas colunas (capture_date no período OU
-- production_deadline no período), não um AND — um índice composto nas
-- duas colunas não ajudaria o lado do OR que não bate com a ordem das
-- colunas.
create index production_tasks_organization_id_capture_date_idx
  on public.production_tasks (organization_id, capture_date);

create index production_tasks_organization_id_production_deadline_idx
  on public.production_tasks (organization_id, production_deadline);
