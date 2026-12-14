-- Incrementos A e B: lançamentos independentes sobre recebíveis/pagáveis,
-- recorrência de receita, saldo de abertura e transferências.
do $$ begin
  if to_regprocedure('public.current_profile_role()') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261214100100_role_permissions.sql';
  end if;
  if not exists (select 1 from pg_enum where enumtypid = 'public.financial_category_dre_group'::regtype
                  and enumlabel = 'NON_OPERATING') then
    raise exception 'Pré-requisito ausente: aplique antes 20261216100000 (sozinha)';
  end if;
end $$;

alter table public.financial_categories drop constraint financial_categories_dre_group_matches_kind;
alter table public.financial_categories add constraint financial_categories_dre_group_matches_kind check (
  dre_group = 'NON_OPERATING'
  or (kind = 'REVENUE' and dre_group in ('GROSS_REVENUE', 'DEDUCTION'))
  or (kind = 'EXPENSE' and dre_group in ('DIRECT_COST', 'OPERATING_EXPENSE')));

-- Lançamento independente: cliente e fornecedor opcionais.
alter table public.receivables alter column client_id drop not null;
alter table public.payables alter column supplier_name drop not null;

alter table public.receivables
  add column counterparty text,
  add column payment_method text,
  add column notes text,
  add column scheduled_for date,
  add column recurring_template_id uuid,
  add column request_id uuid;
alter table public.payables
  add column payment_method text,
  add column notes text,
  add column scheduled_for date,
  add column request_id uuid;
alter table public.receivables add constraint receivables_payment_method_check check
  (payment_method in ('PIX','BOLETO','TRANSFER','CREDIT_CARD','DEBIT_CARD','CASH','OTHER'));
alter table public.payables add constraint payables_payment_method_check check
  (payment_method in ('PIX','BOLETO','TRANSFER','CREDIT_CARD','DEBIT_CARD','CASH','OTHER'));
-- duplo clique / reenvio do formulário não cria dois lançamentos
create unique index receivables_request_key on public.receivables (organization_id, request_id);
create unique index payables_request_key on public.payables (organization_id, request_id);

-- Recorrência: o modelo existente passa a servir também para receitas.
alter table public.recurring_expense_templates
  alter column supplier_name drop not null,
  add column kind text not null default 'EXPENSE' check (kind in ('EXPENSE','REVENUE')),
  add column description text,
  add column client_id uuid,
  add constraint recurring_templates_client_same_organization
    foreign key (client_id, organization_id) references public.clients (id, organization_id);
alter table public.receivables add constraint receivables_recurring_template_same_organization
  foreign key (recurring_template_id, organization_id)
  references public.recurring_expense_templates (id, organization_id);
create unique index receivables_recurring_competence_key
  on public.receivables (recurring_template_id, competence_date);

-- Saldo de abertura: não toca no saldo inicial antigo (reversível).
alter table public.financial_accounts
  add column opening_balance numeric(14, 2),
  add column opening_date date,
  add constraint financial_accounts_opening_pair check ((opening_balance is null) = (opening_date is null));

create table public.financial_transfers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount numeric(14, 2) not null check (amount > 0),
  transferred_at date not null,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  reversed_at timestamptz,
  constraint financial_transfers_distinct check (from_account_id <> to_account_id),
  constraint financial_transfers_from_fk foreign key (from_account_id, organization_id)
    references public.financial_accounts (id, organization_id),
  constraint financial_transfers_to_fk foreign key (to_account_id, organization_id)
    references public.financial_accounts (id, organization_id)
);
create index financial_transfers_org_date_idx on public.financial_transfers (organization_id, transferred_at);
alter table public.financial_transfers enable row level security;
revoke all on public.financial_transfers from anon, authenticated;
grant select, insert on public.financial_transfers to authenticated;
grant update (reversed_at) on public.financial_transfers to authenticated;
create policy financial_transfers_admin on public.financial_transfers for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

-- Integridade dos títulos (vale também para chamadas diretas à API).
create or replace function public.guard_financial_title()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_paid numeric; v_kind public.financial_category_kind;
  v_expected public.financial_category_kind := case tg_table_name when 'receivables' then 'REVENUE' else 'EXPENSE' end;
begin
  if new.category_id is not null and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) then
    select kind into v_kind from public.financial_categories where id = new.category_id;
    if v_kind <> v_expected then raise exception 'QARVON_CATEGORY_KIND'; end if;
  end if;
  if tg_op = 'UPDATE' and (new.amount < old.amount or (new.status = 'CANCELLED' and old.status <> 'CANCELLED')) then
    if tg_table_name = 'receivables' then
      select coalesce(sum(amount), 0) into v_paid from public.receivable_payments where receivable_id = new.id and reversed_at is null;
    else
      select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_id = new.id and reversed_at is null;
    end if;
    if v_paid > 0 and (new.status = 'CANCELLED' or new.amount < v_paid) then raise exception 'QARVON_HAS_PAYMENTS'; end if;
  end if;
  return new;
end $$;
create trigger guard_financial_title before insert or update on public.receivables
  for each row execute function public.guard_financial_title();
create trigger guard_financial_title before insert or update on public.payables
  for each row execute function public.guard_financial_title();

-- Liquidação só com data efetiva: agendamento futuro não é pagamento.
create or replace function public.guard_payment_date()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.paid_at > (select (now() at time zone timezone)::date from public.organizations where id = new.organization_id) then
    raise exception 'QARVON_FUTURE_PAYMENT';
  end if;
  return new;
end $$;
create trigger guard_payment_date before insert on public.receivable_payments
  for each row execute function public.guard_payment_date();
create trigger guard_payment_date before insert on public.payable_payments
  for each row execute function public.guard_payment_date();

-- Modelo de receita nunca gera conta a pagar (nem pelo código anterior).
create or replace function public.guard_recurring_kind()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_kind text;
begin
  if tg_table_name = 'payables' then
    if new.recurring_expense_template_id is null then return new; end if;
    select kind into v_kind from public.recurring_expense_templates where id = new.recurring_expense_template_id;
    if v_kind = 'REVENUE' then return null; end if;
  else
    if new.recurring_template_id is null then return new; end if;
    select kind into v_kind from public.recurring_expense_templates where id = new.recurring_template_id;
    if v_kind <> 'REVENUE' then raise exception 'QARVON_RECURRING_KIND'; end if;
  end if;
  return new;
end $$;
create trigger guard_recurring_kind before insert on public.payables
  for each row execute function public.guard_recurring_kind();
create trigger guard_recurring_kind before insert on public.receivables
  for each row execute function public.guard_recurring_kind();

-- Lançamento + liquidação na mesma transação. SECURITY INVOKER: RLS e papéis
-- valem como numa escrita direta; a liquidação reutiliza as RPCs existentes.
create or replace function public.create_financial_entry(
  p_type text, p_entry jsonb, p_account_id uuid default null, p_paid_at date default null
) returns uuid language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_request uuid := (p_entry->>'request_id')::uuid;
  v_amount numeric(14, 2) := (p_entry->>'amount')::numeric;
  v_id uuid;
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  if p_type not in ('REVENUE','EXPENSE') or (p_account_id is null) <> (p_paid_at is null) then
    raise exception 'QARVON_INVALID_INPUT';
  end if;

  if p_type = 'REVENUE' then
    select id into v_id from public.receivables where organization_id = v_org and request_id = v_request;
    if v_id is not null then return v_id; end if;
    insert into public.receivables (organization_id, client_id, category_id, description, competence_date,
      due_date, amount, counterparty, payment_method, notes, scheduled_for, request_id)
    values (v_org, (p_entry->>'client_id')::uuid, (p_entry->>'category_id')::uuid, p_entry->>'description',
      (p_entry->>'competence_date')::date, (p_entry->>'due_date')::date, v_amount, p_entry->>'counterparty',
      p_entry->>'payment_method', p_entry->>'notes', (p_entry->>'scheduled_for')::date, v_request)
    returning id into v_id;
    if p_account_id is not null then
      perform public.register_receivable_payment(v_id, p_account_id, v_amount, p_paid_at, null);
    end if;
  else
    select id into v_id from public.payables where organization_id = v_org and request_id = v_request;
    if v_id is not null then return v_id; end if;
    insert into public.payables (organization_id, client_id, category_id, cost_center_id, description,
      competence_date, due_date, amount, supplier_name, payment_method, notes, scheduled_for, request_id)
    values (v_org, (p_entry->>'client_id')::uuid, (p_entry->>'category_id')::uuid,
      (p_entry->>'cost_center_id')::uuid, p_entry->>'description', (p_entry->>'competence_date')::date,
      (p_entry->>'due_date')::date, v_amount, p_entry->>'counterparty', p_entry->>'payment_method',
      p_entry->>'notes', (p_entry->>'scheduled_for')::date, v_request)
    returning id into v_id;
    if p_account_id is not null then
      perform public.register_payable_payment(v_id, p_account_id, v_amount, p_paid_at, null);
    end if;
  end if;
  return v_id;
end $$;
revoke all on function public.create_financial_entry(text, jsonb, uuid, date) from public, anon;
grant execute on function public.create_financial_entry(text, jsonb, uuid, date) to authenticated;

-- Categorias iniciais. Não altera as existentes ("Gestão de tráfego pago" já
-- cobre "Tráfego pago").
insert into public.financial_categories (organization_id, name, kind, dre_group)
select o.id, s.name, s.kind::public.financial_category_kind, s.grp::public.financial_category_dre_group
from public.organizations o
cross join (values
  ('Projetos avulsos','REVENUE','GROSS_REVENUE'),
  ('Outras receitas operacionais','REVENUE','GROSS_REVENUE'),
  ('Pró-labore','EXPENSE','OPERATING_EXPENSE'),
  ('Salários','EXPENSE','OPERATING_EXPENSE'),
  ('Prestadores de serviço','EXPENSE','DIRECT_COST'),
  ('Softwares e assinaturas','EXPENSE','OPERATING_EXPENSE'),
  ('Inteligência artificial','EXPENSE','OPERATING_EXPENSE'),
  ('Hospedagem e infraestrutura','EXPENSE','OPERATING_EXPENSE'),
  ('Marketing próprio','EXPENSE','OPERATING_EXPENSE'),
  ('Equipamentos','EXPENSE','OPERATING_EXPENSE'),
  ('Internet e telefone','EXPENSE','OPERATING_EXPENSE'),
  ('Impostos','EXPENSE','OPERATING_EXPENSE'),
  ('Contabilidade','EXPENSE','OPERATING_EXPENSE'),
  ('Tarifas bancárias','EXPENSE','OPERATING_EXPENSE'),
  ('Deslocamentos','EXPENSE','OPERATING_EXPENSE'),
  ('Outras despesas','EXPENSE','OPERATING_EXPENSE'),
  ('Aporte de sócios','REVENUE','NON_OPERATING'),
  ('Empréstimo recebido','REVENUE','NON_OPERATING'),
  ('Amortização de empréstimo','EXPENSE','NON_OPERATING'),
  ('Distribuição de lucros','EXPENSE','NON_OPERATING')
) as s(name, kind, grp)
on conflict (organization_id, name) do nothing;
