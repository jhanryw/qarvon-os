-- docs/specs/03-meta-marketing.md §2 — cada nível com FK composta para o
-- nível acima (tenant-safe) e para ad_accounts.
create table public.ad_sets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  campaign_id uuid not null,
  ad_account_id uuid not null,

  meta_id text not null,
  name text not null,
  status text not null,

  meta_created_time timestamptz,
  meta_updated_time timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ad_sets_meta_id_not_blank check (length(trim(meta_id)) > 0),

  constraint ad_sets_campaign_same_organization
    foreign key (campaign_id, organization_id)
    references public.campaigns (id, organization_id),
  constraint ad_sets_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id),

  constraint ad_sets_organization_id_meta_id_key
    unique (organization_id, meta_id),

  -- Alvo da FK composta em ads/ad_metrics_daily.
  constraint ad_sets_id_organization_id_key unique (id, organization_id)
);

create trigger ad_sets_set_updated_at
  before update on public.ad_sets
  for each row
  execute function public.set_updated_at();

create index ad_sets_organization_id_campaign_id_idx
  on public.ad_sets (organization_id, campaign_id);
