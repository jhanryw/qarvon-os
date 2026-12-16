-- Incremento 3: verba e autonomia das contas de anúncios. Aditiva.
-- Uma conta de anúncios = um único registro de saldo (mesmo que atenda várias frentes).

create table public.ad_budget_settings (
  ad_account_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_mode text check (payment_mode in ('PREPAID','POSTPAID')), -- null: usa o que a Meta informar
  control_enabled boolean not null default true,
  window_days integer not null default 7 check (window_days between 1 and 30),
  off_weekdays smallint[] not null default '{}' check (off_weekdays <@ array[0,1,2,3,4,5,6]::smallint[] and cardinality(off_weekdays) < 7),
  surcharge_pct numeric(5,2) not null default 0 check (surcharge_pct between 0 and 50),
  reminder_hours integer check (reminder_hours between 1 and 168),
  updated_at timestamptz not null default now(),
  foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id) on delete cascade
);

-- O que a Marketing API informa (escrita só pelo job/sincronização).
create table public.ad_budget_api_snapshots (
  ad_account_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  is_prepay boolean,
  spend_cap numeric(14,2),
  amount_spent numeric(14,2),
  amount_due numeric(14,2),
  account_status integer,
  synced_at timestamptz not null,
  foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id) on delete cascade
);

-- Livro de registros manuais, somente inclusão. Correção = nova leitura ou ajuste.
create table public.ad_budget_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  ad_account_id uuid not null,
  kind text not null check (kind in ('BALANCE','RECHARGE','ADJUSTMENT')),
  amount numeric(14,2) not null,
  occurred_at timestamptz not null default now(),
  -- gasto do dia já sincronizado quando o saldo foi lido (não é descontado de novo)
  day_spend_at_entry numeric(14,2) not null default 0,
  note text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint ad_budget_entries_amount check (
    (kind = 'BALANCE' and amount >= 0) or (kind = 'RECHARGE' and amount > 0) or (kind = 'ADJUSTMENT' and amount <> 0)),
  foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id) on delete cascade
);
create index ad_budget_entries_account_idx on public.ad_budget_entries (organization_id, ad_account_id, occurred_at desc);

-- Eventos de verba: fila que o Incremento 4 (push) vai consumir. dedupe_key garante idempotência.
create table public.ad_budget_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  ad_account_id uuid not null,
  kind text not null check (kind in ('LOW_3D','LOW_2D','LOW_1D','DEPLETED','REMINDER','RESOLVED')),
  dedupe_key text not null,
  message text not null,
  balance numeric(14,2),
  autonomy_days numeric(8,2),
  occurred_at timestamptz not null default now(),
  unique (organization_id, dedupe_key),
  foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id) on delete cascade
);
create index ad_budget_events_account_idx on public.ad_budget_events (organization_id, ad_account_id, occurred_at desc);

create or replace function public._ad_budget_entry_defaults()
returns trigger language plpgsql set search_path = public
as $$
declare v_tz text; v_day date;
begin
  if new.occurred_at > now() + interval '5 minutes' then raise exception 'QARVON_INVALID_INPUT'; end if;
  if auth.uid() is not null then new.created_by := auth.uid(); new.created_at := now(); end if;
  select timezone into v_tz from public.ad_accounts where id = new.ad_account_id and organization_id = new.organization_id;
  if v_tz is null then raise exception 'QARVON_INVALID_INPUT'; end if;
  new.day_spend_at_entry := 0;
  v_day := (new.occurred_at at time zone v_tz)::date;
  -- leitura retroativa de dia anterior: desconta o dia inteiro (estimativa conservadora)
  if new.kind = 'BALANCE' and v_day = (now() at time zone v_tz)::date then
    select coalesce(sum(spend), 0) into new.day_spend_at_entry from public.ad_metrics_daily
      where organization_id = new.organization_id and ad_account_id = new.ad_account_id and entity_type = 'AD_ACCOUNT' and date = v_day;
  end if;
  return new;
end $$;
create trigger ad_budget_entries_defaults before insert on public.ad_budget_entries
  for each row execute function public._ad_budget_entry_defaults();

alter table public.ad_budget_settings enable row level security;
alter table public.ad_budget_api_snapshots enable row level security;
alter table public.ad_budget_entries enable row level security;
alter table public.ad_budget_events enable row level security;
revoke all on public.ad_budget_settings, public.ad_budget_api_snapshots, public.ad_budget_entries, public.ad_budget_events from anon, authenticated;
grant select, insert, update on public.ad_budget_settings to authenticated;
grant select, insert on public.ad_budget_entries to authenticated;
grant select on public.ad_budget_api_snapshots, public.ad_budget_events to authenticated;
grant all on public.ad_budget_settings, public.ad_budget_api_snapshots, public.ad_budget_entries, public.ad_budget_events to service_role;

create policy ad_budget_settings_team on public.ad_budget_settings for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'))
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy ad_budget_entries_select on public.ad_budget_entries for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy ad_budget_entries_insert on public.ad_budget_entries for insert to authenticated
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy ad_budget_snapshots_select on public.ad_budget_api_snapshots for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy ad_budget_events_select on public.ad_budget_events for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
