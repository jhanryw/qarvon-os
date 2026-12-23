-- Push de lead e de reunião. Aditiva. Aplicar ANTES de publicar o código.
-- O gatilho grava só a intenção (outbox) na MESMA transação que persiste o lead/reserva: nada se perde se o processo
-- cair, nada é anunciado se a transação falhar, e (organização, chave) impede repetição. O envio é do app.
-- Falha ao gravar a intenção NUNCA derruba o formulário nem o agendamento (bloco com exception).
-- Rollback: drop trigger form_sessions_notify_lead on public.form_sessions; drop trigger public_bookings_notify on public.public_bookings;
--   drop function public._notify_form_lead(), public._notify_booking(); drop table public.notification_outbox;

alter table public.notifications drop constraint notifications_topic_check;
alter table public.notifications add constraint notifications_topic_check
  check (topic in ('SUMMARY','PERFORMANCE','BUDGET','SYNC','TEST','LEAD','BOOKING'));
alter table public.notifications add column public_body text; -- texto sem dados do cliente, para a tela bloqueada

alter table public.notification_preferences
  add column leads boolean not null default true,
  add column bookings boolean not null default true,
  add column lead_name boolean not null default true; -- mostrar o nome do lead na tela bloqueada

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('LEAD_CREATED','BOOKING_CREATED','BOOKING_CANCELLED','BOOKING_RESCHEDULED')),
  ref_id uuid not null, -- LEAD_CREATED: form_sessions.id; demais: public_bookings.id (sem FK: a exclusão segue as regras atuais)
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  attempts integer not null default 0,
  last_error text check (length(last_error) <= 200),
  unique (organization_id, dedupe_key)
);
create index notification_outbox_pending_idx on public.notification_outbox (created_at) where processed_at is null;
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;
grant all on public.notification_outbox to service_role;

-- Só captação automática de lead NOVO (envio manual pelo OS tem forwarded_by; recontato é LINKED_EXISTING).
create or replace function public._notify_form_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.crm_status = 'LINKED_NEW' and old.crm_status is distinct from new.crm_status and new.forwarded_by is null and new.lead_id is not null then
    begin
      insert into public.notification_outbox (organization_id, kind, ref_id, dedupe_key)
        values (new.organization_id, 'LEAD_CREATED', new.id, 'lead:' || new.lead_id)
        on conflict (organization_id, dedupe_key) do nothing;
    exception when others then
      raise warning 'notification_outbox (lead): %', sqlstate;
    end;
  end if;
  return new;
end $$;
revoke execute on function public._notify_form_lead() from public, anon, authenticated, service_role;
create trigger form_sessions_notify_lead after update of crm_status on public.form_sessions
  for each row execute function public._notify_form_lead();

create or replace function public._notify_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_kind text; v_key text;
begin
  if tg_op = 'INSERT' then
    v_kind := 'BOOKING_CREATED'; v_key := 'booking:' || new.id || ':created';
  elsif new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
    v_kind := 'BOOKING_CANCELLED'; v_key := 'booking:' || new.id || ':cancelled';
  elsif new.status = 'CONFIRMED' and new.reschedule_count > old.reschedule_count then
    v_kind := 'BOOKING_RESCHEDULED'; v_key := 'booking:' || new.id || ':rescheduled:' || new.reschedule_count;
  else
    return new;
  end if;
  begin
    insert into public.notification_outbox (organization_id, kind, ref_id, dedupe_key)
      values (new.organization_id, v_kind, new.id, v_key)
      on conflict (organization_id, dedupe_key) do nothing;
  exception when others then
    raise warning 'notification_outbox (agendamento): %', sqlstate;
  end;
  return new;
end $$;
revoke execute on function public._notify_booking() from public, anon, authenticated, service_role;
create trigger public_bookings_notify after insert or update of status, reschedule_count on public.public_bookings
  for each row execute function public._notify_booking();

notify pgrst, 'reload schema';
