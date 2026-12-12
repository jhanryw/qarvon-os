-- Elegibilidade de campanhas para "Custo por conversa" (consolidado):
-- guarda a meta de desempenho (optimization_goal) e o destino de
-- conversão (destination_type) de cada conjunto de anúncios, lidos da
-- Marketing API. Ambas nullable e aditivas — nenhum dado existente é
-- alterado; ficam NULL até a próxima sincronização de estrutura da conta
-- (sem necessidade de reimportar métricas históricas).
begin;

alter table public.ad_sets
  add column if not exists optimization_goal text,
  add column if not exists destination_type text;

comment on column public.ad_sets.optimization_goal is
  'Meta de desempenho do conjunto na Meta (ex.: CONVERSATIONS, LEAD_GENERATION). NULL = ainda não sincronizado.';
comment on column public.ad_sets.destination_type is
  'Destino de conversão do conjunto na Meta (ex.: WHATSAPP, MESSENGER, INSTAGRAM_DIRECT, WEBSITE). NULL = ainda não sincronizado.';

commit;
