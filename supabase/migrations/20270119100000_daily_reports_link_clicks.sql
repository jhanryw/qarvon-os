-- Motor de notificações, Etapa 2: cliques no link e relatórios diários por cliente.
-- Aditiva e compatível com o código publicado. Requer 20270116100000 e 20270118100000. Aplicar ANTES de publicar o código.
-- Transacional: se algo falhar, nada é aplicado. Rollback: supabase/maintenance/rollback_20270119100000.sql

begin;
set local lock_timeout = '5s'; -- se uma sincronização estiver gravando, desiste sem travar (basta rodar de novo)

do $$ begin
  if to_regclass('public.notification_occurrences') is null
    or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sync_log' and column_name = 'lease_token') then
    raise exception 'Pré-requisito ausente: aplique 20270116100000 e 20270118100000 antes.';
  end if;
end $$;

-- NULL = a Meta não informou (nunca zero). Linhas antigas ficam NULL até serem sincronizadas de novo.
alter table public.ad_metrics_daily add column link_clicks bigint check (link_clicks >= 0);

-- mesma função de 20270116100000, só com link_clicks (privilégios são preservados pelo "or replace")
create or replace function public.meta_sync_commit(
  p_run uuid, p_token uuid, p_entity text, p_rows jsonb, p_state jsonb,
  p_completed integer, p_total integer, p_synced_since date, p_synced_until date, p_lease_seconds integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v public.sync_log; v_org uuid; v_acc uuid; v_rows jsonb := coalesce(p_rows, '[]'::jsonb);
begin
  select * into v from public.sync_log where id = p_run for update;
  if not found or v.status <> 'RUNNING' or v.lease_token is distinct from p_token then return false; end if;
  v_org := v.organization_id; v_acc := v.ad_account_id;

  if p_entity = 'campaigns' then
    insert into public.campaigns (organization_id, ad_account_id, meta_id, name, status, objective, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, r.meta_id, r.name, r.status, r.objective, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(meta_id text, name text, status text, objective text, meta_created_time timestamptz, meta_updated_time timestamptz)
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, objective = excluded.objective,
      ad_account_id = excluded.ad_account_id, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'ad_sets' then
    insert into public.ad_sets (organization_id, ad_account_id, campaign_id, meta_id, name, status, optimization_goal, destination_type,
        promoted_custom_event_type, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, c.id, r.meta_id, r.name, r.status, r.optimization_goal, r.destination_type,
        r.promoted_custom_event_type, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(campaign_meta_id text, meta_id text, name text, status text, optimization_goal text,
        destination_type text, promoted_custom_event_type text, meta_created_time timestamptz, meta_updated_time timestamptz)
      join public.campaigns c on c.organization_id = v_org and c.ad_account_id = v_acc and c.meta_id = r.campaign_meta_id
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, campaign_id = excluded.campaign_id,
      ad_account_id = excluded.ad_account_id, optimization_goal = excluded.optimization_goal, destination_type = excluded.destination_type,
      promoted_custom_event_type = excluded.promoted_custom_event_type, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'ads' then
    insert into public.ads (organization_id, ad_account_id, ad_set_id, meta_id, name, status, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, s.id, r.meta_id, r.name, r.status, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(ad_set_meta_id text, meta_id text, name text, status text, meta_created_time timestamptz, meta_updated_time timestamptz)
      join public.ad_sets s on s.organization_id = v_org and s.ad_account_id = v_acc and s.meta_id = r.ad_set_meta_id
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, ad_set_id = excluded.ad_set_id,
      ad_account_id = excluded.ad_account_id, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'metrics' then
    insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend, impressions, clicks,
        reach, frequency, leads, conversations_started, purchases, conversion_value, add_to_cart, link_clicks, synced_at)
      select distinct on (r.entity_type, e.id, r.date) v_org, v_acc, r.entity_type, e.id, r.date, r.currency, r.spend, r.impressions, r.clicks,
        r.reach, r.frequency, r.leads, r.conversations_started, r.purchases, r.conversion_value, r.add_to_cart, r.link_clicks, now()
      from jsonb_to_recordset(v_rows) as r(entity_type text, entity_meta_id text, date date, currency text, spend numeric, impressions bigint,
        clicks bigint, reach bigint, frequency numeric, leads bigint, conversations_started bigint, purchases bigint, conversion_value numeric, add_to_cart bigint, link_clicks bigint)
      cross join lateral (
        select v_acc as id where r.entity_type = 'AD_ACCOUNT'
        union all select c.id from public.campaigns c where r.entity_type = 'CAMPAIGN' and c.organization_id = v_org and c.ad_account_id = v_acc and c.meta_id = r.entity_meta_id
        union all select s.id from public.ad_sets s where r.entity_type = 'AD_SET' and s.organization_id = v_org and s.ad_account_id = v_acc and s.meta_id = r.entity_meta_id
        union all select a.id from public.ads a where r.entity_type = 'AD' and a.organization_id = v_org and a.ad_account_id = v_acc and a.meta_id = r.entity_meta_id
      ) e
    on conflict (organization_id, entity_type, entity_id, date) do update set currency = excluded.currency, spend = excluded.spend,
      impressions = excluded.impressions, clicks = excluded.clicks, reach = excluded.reach, frequency = excluded.frequency, leads = excluded.leads,
      conversations_started = excluded.conversations_started, purchases = excluded.purchases, conversion_value = excluded.conversion_value,
      add_to_cart = excluded.add_to_cart, link_clicks = excluded.link_clicks, synced_at = excluded.synced_at;
  elsif p_entity is not null then
    raise exception 'QARVON_INVALID_INPUT';
  end if;

  update public.sync_log set
      state = coalesce(p_state, state),
      chunks_completed = coalesce(p_completed, chunks_completed), chunks_total = coalesce(p_total, chunks_total),
      attempts = case when p_state is null then attempts else 0 end,
      last_error = case when p_state is null then last_error else null end,
      heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => p_lease_seconds)
    where id = p_run;
  if p_synced_since is not null or p_synced_until is not null then
    update public.ad_accounts set
        synced_since = least(synced_since, p_synced_since), synced_until = greatest(synced_until, p_synced_until)
      where id = v_acc and organization_id = v_org;
  end if;
  return true;
end $$;

create table public.client_daily_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  report_date date not null,               -- o dia a que os números se referem
  simulated boolean not null default false,
  complete boolean not null default true,  -- false = sincronização não concluída a tempo
  push_body text not null,
  internal_text text not null,             -- versão completa da agência
  full_text text not null,                 -- versão para copiar no WhatsApp
  generated_at timestamptz not null default now(),
  notified_at timestamptz,
  unique (organization_id, client_id, report_date),
  foreign key (client_id, organization_id) references public.clients(id, organization_id) on delete cascade
);
alter table public.client_daily_reports enable row level security;
create policy client_daily_reports_admin_select on public.client_daily_reports for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
revoke all on public.client_daily_reports from anon, authenticated;
grant select on public.client_daily_reports to authenticated;
grant all on public.client_daily_reports to service_role;

notify pgrst, 'reload schema';
commit;
