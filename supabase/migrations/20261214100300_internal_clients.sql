-- B21 — contas internas (decisão D4). Classificação explícita e auditada.
-- Uma conta interna não pode ter contrato, recebível, serviço contratado ou
-- negociação: assim MRR, receita, ticket, inadimplência e pipeline não são
-- distorcidos por construção. Não classifica nenhum cliente existente.
-- Pré-requisito: falha com mensagem clara em vez de 42883 no meio do script.
do $$ begin
  if to_regprocedure('public.current_profile_role()') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261214100100_role_permissions.sql';
  end if;
end $$;

alter table public.clients add column is_internal boolean not null default false;

create table public.client_classification_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null references public.clients (id) on delete cascade,
  is_internal boolean not null,
  changed_by uuid references public.profiles (id),
  changed_at timestamptz not null default now()
);
create index client_classification_history_client_idx
  on public.client_classification_history (organization_id, client_id);
alter table public.client_classification_history enable row level security;
revoke all on public.client_classification_history from anon, authenticated;
grant select on public.client_classification_history to authenticated;
create policy client_classification_history_select_admin on public.client_classification_history
  for select to authenticated
  using (organization_id = public.current_profile_organization_id()
         and public.current_profile_role() = 'ADMIN');

create or replace function public.audit_client_classification()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_changed boolean;
begin
  v_changed := case when tg_op = 'INSERT' then new.is_internal
                    else new.is_internal is distinct from old.is_internal end;
  if not v_changed then return new; end if;

  if auth.uid() is not null and public.current_profile_role() is distinct from 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.is_internal and (
       exists (select 1 from public.contracts where client_id = new.id)
    or exists (select 1 from public.receivables where client_id = new.id)
    or exists (select 1 from public.client_services where client_id = new.id)
    or exists (select 1 from public.deals where client_id = new.id)
  ) then
    raise exception 'QARVON_CLIENT_HAS_COMMERCIAL_HISTORY';
  end if;
  return new;
end $$;
create trigger audit_client_classification
  before insert or update of is_internal on public.clients
  for each row execute function public.audit_client_classification();

create or replace function public.record_client_classification()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (tg_op = 'INSERT' and new.is_internal)
     or (tg_op = 'UPDATE' and new.is_internal is distinct from old.is_internal) then
    insert into public.client_classification_history (organization_id, client_id, is_internal, changed_by)
    values (new.organization_id, new.id, new.is_internal, auth.uid());
  end if;
  return null;
end $$;
create trigger record_client_classification
  after insert or update of is_internal on public.clients
  for each row execute function public.record_client_classification();

create or replace function public.reject_internal_client()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from public.clients where id = new.client_id and is_internal) then
    raise exception 'QARVON_INTERNAL_CLIENT';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['contracts','receivables','client_services','deals'] loop
    execute format('create trigger reject_internal_client before insert or update of client_id on public.%I
      for each row execute function public.reject_internal_client()', t);
  end loop;
end $$;
