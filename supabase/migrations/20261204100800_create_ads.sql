-- docs/specs/03-meta-marketing.md §2 — último nível da hierarquia
-- (creatives ficam fora do escopo desta sessão, só o anúncio em si).
create table public.ads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ad_set_id uuid not null,
  ad_account_id uuid not null,

  meta_id text not null,
  name text not null,
  status text not null,

  meta_created_time timestamptz,
  meta_updated_time timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ads_meta_id_not_blank check (length(trim(meta_id)) > 0),

  constraint ads_ad_set_same_organization
    foreign key (ad_set_id, organization_id)
    references public.ad_sets (id, organization_id),
  constraint ads_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id),

  constraint ads_organization_id_meta_id_key
    unique (organization_id, meta_id),

  -- Alvo da FK composta em ad_metrics_daily.
  constraint ads_id_organization_id_key unique (id, organization_id)
);

create trigger ads_set_updated_at
  before update on public.ads
  for each row
  execute function public.set_updated_at();

create index ads_organization_id_ad_set_id_idx
  on public.ads (organization_id, ad_set_id);
