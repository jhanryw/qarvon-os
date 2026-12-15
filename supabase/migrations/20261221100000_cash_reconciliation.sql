-- A3: reserva financeira como tipo de conta e conferência manual de saldo.
-- A conferência só registra a divergência; nunca gera receita, despesa ou ajuste.
alter type public.financial_account_type add value if not exists 'RESERVE';

create table public.account_reconciliations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  account_id uuid not null,
  as_of date not null,
  system_balance numeric(14, 2) not null, -- calculado no servidor no momento da conferência
  informed_balance numeric(14, 2) not null,
  difference numeric(14, 2) generated always as (informed_balance - system_balance) stored,
  note text check (note is null or length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (account_id, organization_id) references public.financial_accounts (id, organization_id)
);
create index account_reconciliations_idx on public.account_reconciliations (organization_id, account_id, created_at desc);
alter table public.account_reconciliations enable row level security;
revoke all on public.account_reconciliations from anon, authenticated;
grant select, insert on public.account_reconciliations to authenticated; -- histórico imutável
create policy account_reconciliations_admin on public.account_reconciliations for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
