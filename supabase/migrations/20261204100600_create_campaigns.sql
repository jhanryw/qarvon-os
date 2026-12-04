-- Hierarquia padrão da Meta Marketing API (docs/specs/03-meta-marketing.md
-- §2): ad_accounts → campaigns → ad_sets → ads. Campos espelhados — nunca
-- inventar campo que a API não disponibiliza; confirmar contra a versão
-- vigente antes de consolidar leitura real (docs/DATABASE.md §"Fase 2").
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ad_account_id uuid not null,

  meta_id text not null,
  name text not null,
  status text not null,
  objective text,

  meta_created_time timestamptz,
  meta_updated_time timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint campaigns_meta_id_not_blank check (length(trim(meta_id)) > 0),

  constraint campaigns_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id),

  constraint campaigns_organization_id_meta_id_key
    unique (organization_id, meta_id),

  -- Alvo da FK composta em ad_sets/ad_metrics_daily.
  constraint campaigns_id_organization_id_key unique (id, organization_id)
);

create trigger campaigns_set_updated_at
  before update on public.campaigns
  for each row
  execute function public.set_updated_at();

create index campaigns_organization_id_ad_account_id_idx
  on public.campaigns (organization_id, ad_account_id);
