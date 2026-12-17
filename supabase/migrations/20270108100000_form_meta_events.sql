-- Controle de idempotência dos eventos Lead / QualifiedLead / Schedule enviados à Meta
-- (Conversions API) a partir dos formulários. Uma linha por (organização, event_id): o mesmo
-- marco nunca é enviado duas vezes, e uma organização nunca vê/usa eventos de outra.
-- Sem dados pessoais: guarda apenas ids técnicos e o resultado do envio.
-- Pré-validação: select to_regclass('public.form_meta_events');  -- nulo
-- Recuperação: supabase/maintenance/rollback_20270108100000.sql
do $$ begin
  if to_regclass('public.form_meta_events') is not null then raise exception 'form_meta_events já existe.'; end if;
end $$;

create table public.form_meta_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  event_id text not null check (length(event_id) between 1 and 200),
  milestone text not null check (milestone in ('IDENTIFIED','QUALIFIED','SCHEDULED')),
  lead_id uuid,
  status text not null default 'PENDING' check (status in ('PENDING','SENT','FAILED','SKIPPED')),
  attempts integer not null default 0,
  last_error text check (last_error is null or length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  constraint form_meta_events_unique unique (organization_id, event_id),
  constraint form_meta_events_lead_same_org foreign key (lead_id, organization_id) references public.leads (id, organization_id)
);
create index form_meta_events_status_idx on public.form_meta_events (organization_id, status, created_at desc);
alter table public.form_meta_events enable row level security;
revoke all on public.form_meta_events from anon, authenticated;
grant select on public.form_meta_events to authenticated;
grant all on public.form_meta_events to service_role;
create policy form_meta_events_select_own_org on public.form_meta_events for select to authenticated
  using (organization_id = public.current_profile_organization_id());
-- Pós-validação: select count(*) from public.form_meta_events;  -- 0
