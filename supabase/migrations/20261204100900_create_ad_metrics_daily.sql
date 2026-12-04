-- Métricas diárias por entidade (docs/specs/03-meta-marketing.md §3,
-- docs/DATABASE.md §"Fase 2"). Uma linha por (entity_type, entity_id,
-- date) — granularidade diária, nunca "métrica atual": permite
-- reconstruir qualquer período sem somar indevidamente alcance/frequência
-- entre dias (docs/DECISIONS.md).
--
-- entity_id é polimórfico (aponta para ad_accounts, campaigns, ad_sets ou
-- ads conforme entity_type) — por isso não tem FK própria. ad_account_id
-- é sempre preenchido (inclusive quando entity_type = 'AD_ACCOUNT', onde
-- entity_id = ad_account_id) para manter toda linha tenant-safe via FK
-- composta e permitir RLS/consulta por conta sem depender do campo
-- polimórfico.
create table public.ad_metrics_daily (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ad_account_id uuid not null,

  entity_type text not null
    check (entity_type in ('AD_ACCOUNT', 'CAMPAIGN', 'AD_SET', 'AD')),
  entity_id uuid not null,
  date date not null,

  -- Moeda da conta no momento da sincronização (docs/specs/03 §3 — nunca
  -- agregar moedas diferentes sem conversão explícita).
  currency text not null,

  -- Aditivo entre dias: soma é uma agregação válida.
  spend numeric(14, 2) not null default 0,
  impressions bigint,
  clicks bigint,
  leads bigint,
  conversations_started bigint,
  purchases bigint,
  conversion_value numeric(14, 2),
  add_to_cart bigint,

  -- Não aditivo entre dias: nunca somar diretamente ao agregar múltiplos
  -- dias (média ponderada por impressões quando necessário).
  reach bigint,
  frequency numeric(10, 4),

  -- NULL = métrica indisponível para a API/entidade nesta data (nunca
  -- tratado como 0); 0 = a API confirmou valor zero. Distinção obrigatória
  -- (docs/specs/03-meta-marketing.md §3) — nenhuma coluna acima (exceto
  -- spend/currency, sempre retornadas pela API) tem default.
  synced_at timestamptz not null default now(),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ad_metrics_daily_spend_non_negative check (spend >= 0),

  constraint ad_metrics_daily_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id),

  -- Upsert idempotente: uma linha por entidade/dia.
  constraint ad_metrics_daily_entity_date_key
    unique (organization_id, entity_type, entity_id, date)
);

create trigger ad_metrics_daily_set_updated_at
  before update on public.ad_metrics_daily
  for each row
  execute function public.set_updated_at();

-- Consulta por conta + período (dashboard individual, cálculo de verba).
create index ad_metrics_daily_ad_account_id_date_idx
  on public.ad_metrics_daily (ad_account_id, date);

-- Consulta por entidade específica (campanha/conjunto/anúncio) + período.
create index ad_metrics_daily_entity_type_entity_id_date_idx
  on public.ad_metrics_daily (entity_type, entity_id, date);
