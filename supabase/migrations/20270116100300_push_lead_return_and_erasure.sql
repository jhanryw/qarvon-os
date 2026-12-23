-- Recontato de lead existente gera aviso próprio; excluir o lead remove o nome dele dos avisos. Aditiva, incremental
-- sobre 20270116100100. Não altera regras de exclusão: só reage à exclusão do lead. Aplicar ANTES de publicar o código.
-- Rollback: reaplicar _notify_form_lead de 20270116100100; drop trigger leads_erase_notifications on public.leads;
--   drop trigger notifications_guard_deleted_lead on public.notifications;
--   drop function public._erase_lead_notifications(), public._guard_deleted_lead_notification();

alter table public.notification_outbox drop constraint notification_outbox_kind_check;
alter table public.notification_outbox add constraint notification_outbox_kind_check
  check (kind in ('LEAD_CREATED','LEAD_RETURNED','BOOKING_CREATED','BOOKING_CANCELLED','BOOKING_RESCHEDULED'));

-- Cada sessão do formulário é uma submissão: retentativa e recarga reusam a sessão (e a chave), sem repetir o aviso.
-- Envio manual pelo OS (forwarded_by) não avisa. Sessão gêmea (mesmo formulário e respostas em até 2 min: duas abas,
-- toque duplo) é duplicidade técnica.
create or replace function public._notify_form_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.crm_status in ('LINKED_NEW','LINKED_EXISTING') and old.crm_status is distinct from new.crm_status
     and new.forwarded_by is null and new.lead_id is not null then
    begin
      if new.crm_status = 'LINKED_NEW' then
        insert into public.notification_outbox (organization_id, kind, ref_id, dedupe_key)
          values (new.organization_id, 'LEAD_CREATED', new.id, 'lead:' || new.lead_id)
          on conflict (organization_id, dedupe_key) do nothing;
      elsif not exists (select 1 from public.form_sessions s
          where s.organization_id = new.organization_id and s.lead_id = new.lead_id and s.form_id = new.form_id and s.id <> new.id
            and s.answers = new.answers and s.completed_at > now() - interval '2 minutes') then
        insert into public.notification_outbox (organization_id, kind, ref_id, dedupe_key)
          values (new.organization_id, 'LEAD_RETURNED', new.id, 'lead-return:' || new.id)
          on conflict (organization_id, dedupe_key) do nothing;
      end if;
    exception when others then
      raise warning 'notification_outbox (lead): %', sqlstate;
    end;
  end if;
  return new;
end $$;

-- O aviso fica como histórico (quem recebeu, quando, entrega), sem o nome: anonimizado, lido e arquivado.
-- Arquivado também impede o envio do que ainda estava na fila.
create or replace function public._erase_lead_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications
    set body = 'Lead excluído — os dados foram removidos.', public_body = 'Lead excluído — os dados foram removidos.',
        read_at = coalesce(read_at, now()), archived_at = coalesce(archived_at, now())
    where organization_id = old.organization_id and url = '/crm?lead=' || old.id;
  return old;
end $$;
revoke execute on function public._erase_lead_notifications() from public, anon, authenticated, service_role;
create trigger leads_erase_notifications after delete on public.leads
  for each row execute function public._erase_lead_notifications();

-- Corrida: aviso montado antes da exclusão e gravado depois dela já nasce anonimizado. O bloqueio da linha do lead
-- faz a exclusão simultânea esperar a gravação (e então apagar o nome), ou a gravação enxergar o lead excluído.
create or replace function public._guard_deleted_lead_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.url ~ '^/crm\?lead=[0-9a-f-]{36}$' then
    perform 1 from public.leads where id = substring(new.url from 11)::uuid and organization_id = new.organization_id for key share;
    if not found then
      new.body := 'Lead excluído — os dados foram removidos.';
      new.public_body := new.body;
      new.read_at := now();
      new.archived_at := now();
    end if;
  end if;
  return new;
end $$;
revoke execute on function public._guard_deleted_lead_notification() from public, anon, authenticated, service_role;
create trigger notifications_guard_deleted_lead before insert on public.notifications
  for each row execute function public._guard_deleted_lead_notification();

notify pgrst, 'reload schema';
