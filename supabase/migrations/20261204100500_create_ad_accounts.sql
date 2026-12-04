-- Contas de anúncio da Meta Marketing API (docs/specs/03-meta-marketing.md
-- §2, docs/DATABASE.md §"Fase 2"). Um cliente pode ter múltiplas contas;
-- uma conta pertence a no máximo um cliente. Módulo independente da Meta
-- Conversions API já existente (docs/ARCHITECTURE.md §18) — não
-- compartilha tabelas.
--
-- client_id é NULLABLE (correção desta migration, nunca aplicada em
-- produção — CLAUDE.md §4 permite editar migration não aplicada; ver
-- docs/DECISIONS.md Etapa D continuação). A primeira versão exigia
-- client_id desde a criação, mas o fluxo real de configuração
-- (docs/specs/03-meta-marketing.md §10: "listar contas disponíveis" na
-- Meta, depois "vincular conta a cliente") precisa de um estado
-- intermediário — conta descoberta/importada mas ainda não vinculada a
-- nenhum cliente — e de "desvincular conta" sem apagar o histórico de
-- métricas já sincronizado.
create table public.ad_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid,

  meta_account_id text not null,
  name text not null,
  currency text not null,
  timezone text not null,

  -- Status mirror textual (não enum): a Meta Marketing API expõe seus
  -- próprios valores de account_status, que não foram validados contra a
  -- versão vigente da API nesta sessão (docs/specs/03-meta-marketing.md
  -- §10) — gravar o texto como a API retorna, nunca mapear para um enum
  -- adivinhado.
  status text not null,

  last_synced_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ad_accounts_meta_account_id_not_blank
    check (length(trim(meta_account_id)) > 0),

  constraint ad_accounts_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),

  -- Uma conta Meta não é reimportada duas vezes na mesma organização.
  constraint ad_accounts_organization_id_meta_account_id_key
    unique (organization_id, meta_account_id),

  -- Alvo da FK composta em campaigns/ad_sets/ads/ad_metrics_daily/sync_log.
  constraint ad_accounts_id_organization_id_key unique (id, organization_id)
);

create trigger ad_accounts_set_updated_at
  before update on public.ad_accounts
  for each row
  execute function public.set_updated_at();

-- Contas de um cliente (página individual do cliente, dashboard
-- consolidado por organização).
create index ad_accounts_organization_id_client_id_idx
  on public.ad_accounts (organization_id, client_id);
