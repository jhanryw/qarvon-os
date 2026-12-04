-- Acompanhamento de progresso da importação histórica
-- (docs/specs/03-meta-marketing.md §4): permite a UI mostrar "X de Y
-- intervalos processados" consultando por polling a MESMA linha de
-- sync_log enquanto a Server Action de runHistoricalImport ainda está em
-- execução (ela faz UPDATE incremental nesta linha a cada chunk
-- concluído). Sempre null para sincronização incremental (um único
-- intervalo, sem múltiplos chunks).
alter table public.sync_log
  add column chunks_total integer,
  add column chunks_completed integer;

alter table public.sync_log
  add constraint sync_log_chunks_progress_valid
  check (
    (chunks_total is null and chunks_completed is null)
    or (
      chunks_total is not null
      and chunks_completed is not null
      and chunks_completed >= 0
      and chunks_completed <= chunks_total
    )
  );
