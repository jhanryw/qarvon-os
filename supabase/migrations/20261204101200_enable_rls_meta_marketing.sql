-- Isolamento multi-tenant do módulo de tráfego pago (mesmo padrão de
-- clients/client_services): sem policy de DELETE em nenhuma tabela —
-- histórico de sincronização e métricas nunca são apagados
-- (docs/ARCHITECTURE.md §13, docs/specs/03-meta-marketing.md).
--
-- sync_log e ad_metrics_daily não têm policy de UPDATE: sync_log é
-- fechado por uma nova linha de transição de estado (o worker de
-- sincronização, futuro, usa a service role, que ignora RLS); métricas
-- diárias são upsert (insert ... on conflict), nunca update manual pela
-- aplicação.
alter table public.ad_accounts enable row level security;
alter table public.campaigns enable row level security;
alter table public.ad_sets enable row level security;
alter table public.ads enable row level security;
alter table public.ad_metrics_daily enable row level security;
alter table public.sync_log enable row level security;
alter table public.budget_periods enable row level security;
alter table public.budget_period_accounts enable row level security;

create policy ad_accounts_select_own_org
  on public.ad_accounts
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy ad_accounts_insert_own_org
  on public.ad_accounts
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy ad_accounts_update_own_org
  on public.ad_accounts
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy campaigns_select_own_org
  on public.campaigns
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy ad_sets_select_own_org
  on public.ad_sets
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy ads_select_own_org
  on public.ads
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy ad_metrics_daily_select_own_org
  on public.ad_metrics_daily
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy sync_log_select_own_org
  on public.sync_log
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy budget_periods_select_own_org
  on public.budget_periods
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy budget_periods_insert_own_org
  on public.budget_periods
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy budget_periods_update_own_org
  on public.budget_periods
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy budget_period_accounts_select_own_org
  on public.budget_period_accounts
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy budget_period_accounts_insert_own_org
  on public.budget_period_accounts
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

-- campaigns/ad_sets/ads/ad_metrics_daily/sync_log não têm policy de
-- INSERT para o role authenticated: são escritas só pelo worker de
-- sincronização (service role, fora do escopo desta sessão — sem chamada
-- HTTP real ainda, docs/specs/03-meta-marketing.md §10), nunca pelo
-- usuário final pela UI.
