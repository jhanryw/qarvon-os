-- Motor de notificações, Etapa 1: configuração (agência e cliente), ocorrências e push de lead de qualquer origem.
-- Aditiva. Requer 20270116100100 e 20270116100300. Aplicar ANTES de publicar o código.
-- Tudo nasce desligado: sem configuração, o comportamento de push é o de hoje.
-- Rollback: supabase/maintenance/rollback_20270118100000.sql

create table public.notification_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  updated_at timestamptz not null default now()
);

create table public.client_notification_settings (
  client_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  updated_at timestamptz not null default now(),
  foreign key (client_id, organization_id) references public.clients(id, organization_id) on delete cascade
);

create table public.notification_occurrences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  type text not null check (length(type) between 1 and 60),
  subject text not null check (length(subject) between 1 and 200),
  stage text not null default '',
  severity text not null check (severity in ('INFO','WARNING','CRITICAL')),
  title text not null,
  body text not null,
  simulated boolean not null default false,
  first_detected_at timestamptz not null default now(),
  last_detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  notified_at timestamptz,          -- primeiro push deste acontecimento (nulo = linha de base ou simulação)
  last_notified_on date,            -- dia (fuso da organização) do último aviso
  foreign key (client_id, organization_id) references public.clients(id, organization_id) on delete cascade
);
create unique index notification_occurrences_one_open
  on public.notification_occurrences (organization_id, client_id, type, subject) where resolved_at is null;
create index notification_occurrences_history_idx
  on public.notification_occurrences (organization_id, client_id, first_detected_at desc);

alter table public.notification_settings enable row level security;
alter table public.client_notification_settings enable row level security;
alter table public.notification_occurrences enable row level security;

create policy notification_settings_admin on public.notification_settings for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy client_notification_settings_admin on public.client_notification_settings for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy notification_occurrences_admin_select on public.notification_occurrences for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

revoke all on public.notification_settings, public.client_notification_settings, public.notification_occurrences from anon, authenticated;
grant select, insert, update on public.notification_settings, public.client_notification_settings to authenticated;
grant select on public.notification_occurrences to authenticated;
grant all on public.notification_settings, public.client_notification_settings, public.notification_occurrences to service_role;

-- título sem cliente nem valor, para quem escolheu ocultar na tela bloqueada
alter table public.notifications add column public_title text;
alter table public.notifications add column occurrence_id uuid references public.notification_occurrences(id) on delete set null;

-- Lead de qualquer origem (integração/landing page, cadastro manual, calculadora, agendamento).
-- Gatilho ADIADO: roda no commit, depois do aviso do formulário; a mesma chave 'lead:<id>' impede o segundo aviso.
alter table public.notification_outbox drop constraint notification_outbox_kind_check;
alter table public.notification_outbox add constraint notification_outbox_kind_check
  check (kind in ('LEAD_CREATED','LEAD_RETURNED','LEAD_ADDED','BOOKING_CREATED','BOOKING_CANCELLED','BOOKING_RESCHEDULED'));

create or replace function public._notify_new_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into public.notification_outbox (organization_id, kind, ref_id, dedupe_key)
      values (new.organization_id, 'LEAD_ADDED', new.id, 'lead:' || new.id)
      on conflict (organization_id, dedupe_key) do nothing;
  exception when others then
    raise warning 'notification_outbox (lead): %', sqlstate;
  end;
  return null;
end $$;
revoke execute on function public._notify_new_lead() from public, anon, authenticated, service_role;
create constraint trigger leads_notify_new after insert on public.leads
  deferrable initially deferred for each row execute function public._notify_new_lead();

notify pgrst, 'reload schema';
