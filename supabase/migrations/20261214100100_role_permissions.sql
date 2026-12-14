-- B13 — matriz de permissões por papel.
-- Três camadas distintas: autenticação (Supabase Auth), isolamento por
-- organização (policies já existentes) e autorização por módulo (aqui,
-- com policies RESTRICTIVE somadas às existentes, mais triggers para as
-- escritas feitas por funções SECURITY DEFINER). Não altera dados.

-- Pré-requisitos: sem eles o script inteiro é revertido com um erro pouco claro.
do $$ begin
  if to_regclass('public.report_templates') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261211100000_create_report_templates.sql';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'profiles' and policyname = 'profiles_select_self') then
    raise exception 'Pré-requisito ausente: aplique antes 20261213100000 (bloqueio de usuários inativos)';
  end if;
end $$;

create or replace function public.current_profile_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;
revoke all on function public.current_profile_role() from public;
grant execute on function public.current_profile_role() to authenticated, service_role;

-- Financeiro e contratos completos: só ADMIN.
do $$
declare t text;
begin
  foreach t in array array[
    'financial_accounts','financial_categories','cost_centers','receivables','receivable_payments',
    'payables','payable_payments','recurring_expense_templates','receivable_category_splits',
    'contracts','contract_services','contract_versions','contract_status_history',
    'contract_templates','contract_template_sections','contract_template_versions'
  ] loop
    execute format(
      'create policy role_admin_only on public.%I as restrictive for all to authenticated
         using (public.current_profile_role() = ''ADMIN'')
         with check (public.current_profile_role() = ''ADMIN'')', t);
  end loop;

  -- Comercial: ADMIN e SALES.
  foreach t in array array[
    'leads','deals','proposals','proposal_items','lead_stage_history','lead_activities',
    'lead_attribution','lead_submissions','lead_form_events','conversion_events','client_services'
  ] loop
    execute format(
      'create policy role_commercial_only on public.%I as restrictive for all to authenticated
         using (public.current_profile_role() in (''ADMIN'',''SALES''))
         with check (public.current_profile_role() in (''ADMIN'',''SALES''))', t);
  end loop;
end $$;

-- Escritas (inclusive via SECURITY DEFINER). auth.uid() nulo = job com
-- service_role ou fluxo público anônimo, que têm autorização própria.
create or replace function public.enforce_role_write()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_role text;
begin
  if auth.uid() is not null then
    v_role := public.current_profile_role()::text;
    if v_role is null or not (v_role = any (tg_argv)) then
      raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'financial_accounts','financial_categories','cost_centers','receivables','receivable_payments',
    'payables','payable_payments','recurring_expense_templates','receivable_category_splits',
    'contracts','contract_services','contract_versions','contract_status_history',
    'contract_templates','contract_template_sections','contract_template_versions'
  ] loop
    execute format('create trigger enforce_role_write before insert or update or delete on public.%I
      for each row execute function public.enforce_role_write(''ADMIN'')', t);
  end loop;

  -- PRODUCTION só lê clientes e tráfego, e não escreve no comercial.
  foreach t in array array[
    'leads','deals','proposals','proposal_items','lead_stage_history','lead_activities',
    'conversion_events','client_services','pipelines','pipeline_stages','lost_reasons','lead_sources',
    'clients','client_internal_owners','ad_accounts','budget_periods','budget_period_accounts',
    'optimization_logs','report_templates'
  ] loop
    execute format('create trigger enforce_role_write before insert or update or delete on public.%I
      for each row execute function public.enforce_role_write(''ADMIN'',''SALES'')', t);
  end loop;
end $$;

-- Resumo comercial de contratos (sem texto, arquivo assinado, multa ou rateio).
create or replace function public.list_contract_summaries(p_client_id uuid default null)
returns table (
  id uuid, client_id uuid, client_name text, title text, status public.contract_status,
  billing_type text, monthly_value numeric, total_value numeric, starts_at date, ends_at date
)
language sql stable security definer set search_path = public
as $$
  select c.id, c.client_id, cl.trade_name, c.title, c.status,
         c.billing_type::text, c.monthly_value, c.total_value, c.starts_at, c.ends_at
    from public.contracts c
    join public.clients cl on cl.id = c.client_id and cl.organization_id = c.organization_id
   where c.organization_id = public.current_profile_organization_id()
     and public.current_profile_role() in ('ADMIN','SALES')
     and (p_client_id is null or c.client_id = p_client_id)
   order by c.starts_at desc nulls last, c.title
$$;
revoke all on function public.list_contract_summaries(uuid) from public, anon;
grant execute on function public.list_contract_summaries(uuid) to authenticated;

-- Acesso executivo: independente do papel. Sem policy de escrita: só o
-- proprietário do banco (SQL Editor) concede ou revoga.
create table public.executive_access (
  profile_id uuid primary key,
  organization_id uuid not null references public.organizations (id),
  granted_at timestamptz not null default now(),
  constraint executive_access_profile_same_organization
    foreign key (profile_id, organization_id) references public.profiles (id, organization_id)
);
alter table public.executive_access enable row level security;
revoke all on public.executive_access from anon, authenticated;
grant select on public.executive_access to authenticated;
create policy executive_access_select_self on public.executive_access
  for select to authenticated
  using (profile_id = auth.uid() and organization_id = public.current_profile_organization_id());

create or replace function public.has_executive_access()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.executive_access e
    join public.profiles p on p.id = e.profile_id and p.active
    where e.profile_id = auth.uid() and e.organization_id = p.organization_id
  )
$$;
revoke all on function public.has_executive_access() from public, anon;
grant execute on function public.has_executive_access() to authenticated;
