# Migrations pendentes (executar manualmente no SQL Editor)

Antes de tudo, rode `supabase/maintenance/04_diagnostico_migrations_pendentes.sql` (somente leitura) e execute apenas as que retornarem `aplicada = false`, na ordem abaixo, parando no primeiro erro. As migrations 1–3 não são idempotentes; 4–5 usam `if not exists`.

## 1. `supabase/migrations/20261210090000_add_production_tasks_date_overlay_indexes.sql`

```sql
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
```

## 2. `supabase/migrations/20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`

```sql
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
```

## 3. `supabase/migrations/20261211100000_create_report_templates.sql`

```sql
-- Construtor avançado de relatórios (ETAPA 4,
-- docs/specs/03-meta-marketing.md §7) — persistência de modelos
-- personalizados e do modelo padrão por conta de anúncio. Não existia
-- nenhuma tabela de relatórios/templates/histórico antes desta migration
-- (confirmado em types/database.ts) — nenhum histórico de relatórios
-- GERADOS é criado aqui: a especificação só exige preservar um mecanismo
-- de histórico SE um já existisse, e nenhum existe; construir um agora
-- seria escopo não solicitado (CLAUDE.md §3).
--
-- `config` é JSONB com a ReportBuilderConfig inteira (bloco/métricas/
-- ranking/período/etc. — lib/meta-marketing/report-builder/types.ts) em
-- vez de colunas próprias por campo: a configuração é um documento
-- hierárquico que evolui junto com a UI (ex.: incorporar conversões
-- personalizadas no futuro sem reconstruir o módulo, requisito explícito
-- da ETAPA 4 §1) — normalizar cada campo em colunas obrigaria uma
-- migration a cada novo campo de configuração.
create table public.report_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  -- null = modelo disponível para qualquer conta do cliente/organização;
  -- preenchido = modelo (e "padrão") específico de uma conta.
  ad_account_id uuid,
  name text not null,
  config jsonb not null,
  is_default boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint report_templates_name_not_blank check (btrim(name) <> ''),

  constraint report_templates_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id)
);

create trigger report_templates_set_updated_at
  before update on public.report_templates
  for each row
  execute function public.set_updated_at();

create index report_templates_organization_id_idx
  on public.report_templates (organization_id);

create index report_templates_ad_account_id_idx
  on public.report_templates (ad_account_id);

-- Um único modelo padrão por conta de anúncio (requisito explícito:
-- "definir um modelo padrão por conta de anúncio") — índice único parcial
-- em vez de constraint de aplicação, para nunca depender só do frontend
-- para essa garantia (CLAUDE.md §4/§9). Um modelo padrão "global"
-- (ad_account_id null) não é restringido aqui: cada conta sem padrão
-- próprio pode cair em um padrão global sem ambiguidade de qual usar
-- (a aplicação sempre prioriza o padrão específico da conta sobre o
-- global).
create unique index report_templates_one_default_per_account
  on public.report_templates (ad_account_id)
  where is_default and ad_account_id is not null;

alter table public.report_templates enable row level security;

create policy report_templates_select_own_org
  on public.report_templates
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy report_templates_insert_own_org
  on public.report_templates
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_update_own_org
  on public.report_templates
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_delete_own_org
  on public.report_templates
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
```

## 4. `supabase/migrations/20261211110000_add_ad_sets_messaging_classification.sql`

```sql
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
```

## 5. `supabase/migrations/20261211120000_add_ad_sets_promoted_custom_event.sql`

```sql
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
```

