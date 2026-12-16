-- Incremento 4: central de notificações e Web Push. Aditiva.
-- Notificação é a entrega a uma pessoa; a condição continua em meta_marketing_alerts / ad_budget_events.

create table public.notification_preferences (
  profile_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  summary boolean not null default true,
  performance boolean not null default true,
  budget boolean not null default true,
  sync boolean not null default true,
  hide_details boolean not null default true, -- tela bloqueada sem cliente nem valores
  quiet_start time,
  quiet_end time,
  updated_at timestamptz not null default now(),
  foreign key (profile_id, organization_id) references public.profiles (id, organization_id) on delete cascade
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  topic text not null check (topic in ('SUMMARY','PERFORMANCE','BUDGET','SYNC','TEST')),
  severity text not null check (severity in ('INFO','WARNING','CRITICAL')),
  title text not null,
  body text not null,
  url text not null check (url like '/%' and url not like '//%'),
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  acknowledged_at timestamptz,
  snoozed_until timestamptz,
  archived_at timestamptz,
  unique (profile_id, dedupe_key),
  unique (id, profile_id),
  foreign key (profile_id, organization_id) references public.profiles (id, organization_id) on delete cascade
);
create index notifications_inbox_idx on public.notifications (profile_id, created_at desc) where archived_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  device_label text not null default 'Aparelho' check (length(device_label) <= 80),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  revoked_at timestamptz,
  foreign key (profile_id, organization_id) references public.profiles (id, organization_id) on delete cascade
);
create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id) where revoked_at is null;

create table public.push_deliveries (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING','SENDING','SENT','FAILED','SKIPPED')),
  attempts integer not null default 0,
  last_error text check (length(last_error) <= 100),
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (notification_id, subscription_id)
);
create index push_deliveries_queue_idx on public.push_deliveries (status, created_at) where status in ('PENDING','SENDING');

alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_deliveries enable row level security;
revoke all on public.notification_preferences, public.notifications, public.push_subscriptions, public.push_deliveries from anon, authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at, acknowledged_at, snoozed_until, archived_at) on public.notifications to authenticated;
grant select (id, organization_id, profile_id, endpoint, device_label, created_at, last_success_at, revoked_at) on public.push_subscriptions to authenticated;
grant update (revoked_at) on public.push_subscriptions to authenticated;
grant select on public.push_deliveries to authenticated;
grant all on public.notification_preferences, public.notifications, public.push_subscriptions, public.push_deliveries to service_role;

-- cada pessoa só enxerga o que é dela, e só enquanto o perfil está ativo (current_profile_organization_id)
create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id())
  with check (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());
create policy notifications_own_select on public.notifications for select to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());
create policy notifications_own_update on public.notifications for update to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id())
  with check (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());
create policy push_subscriptions_own_select on public.push_subscriptions for select to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());
create policy push_subscriptions_own_update on public.push_subscriptions for update to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id())
  with check (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());
create policy push_deliveries_own_select on public.push_deliveries for select to authenticated
  using (exists (select 1 from public.notifications n where n.id = notification_id and n.profile_id = auth.uid()));

-- Vínculo seguro do aparelho à pessoa autenticada. Um endpoint só muda de dono com as mesmas chaves
-- (mesmo navegador, outra pessoa logada).
create or replace function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.current_profile_organization_id();
begin
  if v_org is null or coalesce(public.current_profile_role()::text, '') not in ('ADMIN','SALES')
     or not exists (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'QARVON_FORBIDDEN';
  end if;
  insert into public.push_subscriptions (organization_id, profile_id, endpoint, p256dh, auth, device_label)
  values (v_org, auth.uid(), p_endpoint, p_p256dh, p_auth, coalesce(nullif(trim(p_label), ''), 'Aparelho'))
  on conflict (endpoint) do update
    set organization_id = excluded.organization_id, profile_id = excluded.profile_id, p256dh = excluded.p256dh,
        auth = excluded.auth, device_label = excluded.device_label, revoked_at = null
    where push_subscriptions.profile_id = excluded.profile_id
       or (push_subscriptions.p256dh = excluded.p256dh and push_subscriptions.auth = excluded.auth);
  if not found then raise exception 'QARVON_FORBIDDEN'; end if;
end $$;
revoke all on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
