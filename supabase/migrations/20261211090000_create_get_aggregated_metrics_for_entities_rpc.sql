-- Auditoria de performance (fase 4, frente A): getAggregatedMetricsForEntities
-- (lib/meta-marketing/queries.ts, fase 2) buscava TODAS as linhas diárias
-- cruas de ad_metrics_daily das entidades pedidas (entityIds.length × dias
-- do período, até 9.180 linhas no cenário de referência de 27 anúncios/365
-- dias) para somar em TypeScript. A fase 3 comprovou com PostgREST real que
-- isso é vulnerável a truncamento silencioso quando db-max-rows está
-- configurado (HTTP 200 com menos linhas que o total, sem erro) — a
-- correção da fase 3 (count: "exact" + falha explícita) apenas DETECTA o
-- problema, deixando o dashboard indisponível quando o limite é excedido.
--
-- Esta função agrega no próprio PostgreSQL: o resultado tem no máximo 1
-- linha por entityId pedido (nunca mais que alguns centenas, mesmo com
-- 365 dias de histórico), eliminando o risco de truncamento na origem em
-- vez de apenas detectá-lo, e reduzindo drasticamente o volume de dados
-- transferido pelo PostgREST (de até 9.180 linhas para até 270, no mesmo
-- cenário).
--
-- SECURITY INVOKER (não DEFINER): a função roda com o papel e a sessão de
-- quem chama, então as policies de RLS de ad_metrics_daily são aplicadas
-- normalmente — p_organization_id é um filtro explícito adicional (mesmo
-- padrão já usado no código TypeScript), nunca um substituto do RLS.
--
-- LEFT JOIN a partir de unnest(p_entity_ids): garante uma linha de saída
-- por entityId pedido, mesmo sem nenhuma métrica no período (nunca omite
-- uma entidade — mesma regra que o código TypeScript já seguia).
--
-- SUM() do Postgres ignora NULL e só retorna NULL se TODAS as linhas do
-- grupo forem NULL (ou não houver nenhuma linha) — reproduz exatamente a
-- regra de sumAggregatedMetrics (lib/meta-marketing/budget.ts): métricas
-- não aditivas (reach/frequency) continuam de fora, nunca somadas; spend
-- nunca é NULL no banco, então COALESCE(..., 0) apenas cobre o caso "sem
-- nenhuma linha" (equivalente ao reduce com valor inicial 0 em TypeScript).
create or replace function public.get_aggregated_metrics_for_entities(
  p_organization_id uuid,
  p_entity_type text,
  p_entity_ids uuid[],
  p_since date,
  p_until date
)
returns table (
  entity_id uuid,
  spend numeric,
  impressions bigint,
  clicks bigint,
  leads bigint,
  conversations_started bigint,
  purchases bigint,
  conversion_value numeric,
  add_to_cart bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    ids.entity_id,
    coalesce(sum(m.spend), 0) as spend,
    sum(m.impressions) as impressions,
    sum(m.clicks) as clicks,
    sum(m.leads) as leads,
    sum(m.conversations_started) as conversations_started,
    sum(m.purchases) as purchases,
    sum(m.conversion_value) as conversion_value,
    sum(m.add_to_cart) as add_to_cart
  from unnest(p_entity_ids) as ids(entity_id)
  left join public.ad_metrics_daily m
    on m.entity_id = ids.entity_id
    and m.organization_id = p_organization_id
    and m.entity_type = p_entity_type
    and m.date >= p_since
    and m.date <= p_until
  group by ids.entity_id;
$$;

grant execute on function public.get_aggregated_metrics_for_entities(uuid, text, uuid[], date, date) to authenticated;
