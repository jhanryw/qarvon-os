-- WhatsApp Cloud API: histórico dos envios de teste. Aditiva; não altera nenhum objeto existente.
-- Rollback: supabase/maintenance/rollback_20270120100000.sql

begin;

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null,
  recipient text not null check (recipient ~ '^[0-9]{8,15}$'),
  template_name text not null check (length(template_name) between 1 and 512),
  template_language text not null check (length(template_language) between 2 and 10),
  -- ACCEPTED = aceita pela Meta; entrega e leitura só virão com webhooks.
  status text not null check (status in ('ACCEPTED','FAILED')),
  meta_message_id text,
  meta_message_status text,
  error_code integer,
  error_subcode integer,
  error_message text,
  created_at timestamptz not null default now(),
  foreign key (created_by, organization_id) references public.profiles(id, organization_id)
);
create index whatsapp_messages_org_created_idx on public.whatsapp_messages (organization_id, created_at desc);
create unique index whatsapp_messages_meta_id_idx on public.whatsapp_messages (meta_message_id) where meta_message_id is not null;

alter table public.whatsapp_messages enable row level security;
revoke all on public.whatsapp_messages from anon, authenticated;
grant select on public.whatsapp_messages to authenticated;
grant select, insert, update on public.whatsapp_messages to service_role;
-- Só ADMIN lê, só da própria organização. Sem policy de escrita: grava apenas o servidor (service_role).
create policy whatsapp_messages_select_admin on public.whatsapp_messages for select to authenticated
  using (organization_id = public.current_profile_organization_id()
         and public.current_profile_role() = 'ADMIN');

commit;
