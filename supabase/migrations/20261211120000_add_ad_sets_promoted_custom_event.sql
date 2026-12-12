-- Mapeamento de "resultado" por meta de desempenho: para conjuntos com
-- optimization_goal OFFSITE_CONVERSIONS/VALUE, o resultado (compra, lead...)
-- só é identificável pelo evento personalizado do promoted_object da
-- Meta. Coluna nullable e aditiva; NULL até a próxima sincronização de
-- estrutura da conta (sem backfill de métricas). Depende de
-- 20261211110000_add_ad_sets_messaging_classification.sql só por contexto
-- (colunas irmãs); é independente e idempotente.
begin;

alter table public.ad_sets
  add column if not exists promoted_custom_event_type text;

comment on column public.ad_sets.promoted_custom_event_type is
  'promoted_object.custom_event_type do conjunto na Meta (ex.: PURCHASE, LEAD). NULL = ausente ou ainda não sincronizado.';

commit;
