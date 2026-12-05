-- Bug crítico encontrado na validação ao vivo da Fase 7: os índices
-- únicos parciais usados para a idempotência da geração mensal
-- (receivables_contract_competence_key / payables_recurring_template_competence_key)
-- não podem ser referenciados por `.upsert(rows, { onConflict })` do
-- supabase-js/PostgREST, que gera `ON CONFLICT (colunas)` sem a
-- cláusula WHERE do índice parcial — o Postgres rejeita com
-- "there is no unique or exclusion constraint matching the ON CONFLICT
-- specification" (42P10). Na prática, "Gerar contas do mês" sempre
-- falhava e nunca gerava nenhuma cobrança contratual nem despesa
-- recorrente.
--
-- Correção: trocar os índices parciais por índices únicos "cheios" nas
-- mesmas colunas. Um índice único comum trata cada NULL como distinto
-- dos demais (comportamento padrão do Postgres), então lançamentos
-- manuais (contract_id / recurring_expense_template_id nulos) nunca
-- colidem entre si — o efeito de deduplicação pretendido (uma linha
-- por contrato/competência, uma por despesa recorrente/competência)
-- é preservado, e agora é compatível com onConflict do PostgREST.

drop index public.receivables_contract_competence_key;
create unique index receivables_contract_competence_key
  on public.receivables (contract_id, competence_date);

drop index public.payables_recurring_template_competence_key;
create unique index payables_recurring_template_competence_key
  on public.payables (recurring_expense_template_id, competence_date);
