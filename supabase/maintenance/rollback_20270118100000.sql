-- Rollback de 20270118100000_intelligence_engine. Voltar o código ANTES de executar.
-- Apaga configurações e histórico de ocorrências do motor; avisos já criados permanecem.
begin;
drop trigger if exists leads_notify_new on public.leads;
drop function if exists public._notify_new_lead();
delete from public.notification_outbox where kind = 'LEAD_ADDED';
alter table public.notification_outbox drop constraint notification_outbox_kind_check;
alter table public.notification_outbox add constraint notification_outbox_kind_check
  check (kind in ('LEAD_CREATED','LEAD_RETURNED','BOOKING_CREATED','BOOKING_CANCELLED','BOOKING_RESCHEDULED'));
alter table public.notifications drop column if exists occurrence_id;
alter table public.notifications drop column if exists public_title;
drop table if exists public.notification_occurrences;
drop table if exists public.client_notification_settings;
drop table if exists public.notification_settings;
notify pgrst, 'reload schema';
commit;
