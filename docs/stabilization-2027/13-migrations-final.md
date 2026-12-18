# Migrations pendentes — relação definitiva (ordem de aplicação)

Aplicadas por você até agora: tudo até `20270102100000`. As 7 primeiras abaixo e as 2 ao final (20270111, 20270112) estão **pendentes**, são **aditivas** (sem DROP/ALTER destrutivo de dados existentes) e foram executadas em Postgres local descartável com todas as 120+ migrations anteriores, sem erros.

Regras: uma por vez no SQL Editor, na ordem; a 3ª (`ALTER TYPE`) sozinha; depois de todas: `notify pgrst, 'reload schema';`. Cada bloco traz o SQL completo do arquivo versionado em `supabase/migrations/`.


---

## 1. `20270103100000_external_kpi_snapshots.sql` — Cockpit/Santtorini: snapshots agregados de KPIs externos

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select to_regclass('public.external_kpi_snapshots'), to_regclass('public.external_kpi_sync_state');  -- ambos nulos antes; ambos preenchidos depois
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270103100000.sql`):**
```sql
drop table if exists public.external_kpi_sync_state;
drop table if exists public.external_kpi_snapshots;
```

**SQL:**
```sql
-- Indicadores agregados recebidos de sistemas externos (ERP da Santtorini).
-- Só agregados: sem dados pessoais nem pedidos individuais. Escrita apenas por
-- service_role (job de coleta); leitura só para acesso executivo da organização.
-- Pré-validação (deve ser 0): select count(*) from pg_class where relname in ('external_kpi_snapshots','external_kpi_sync_state');
-- Recuperação: supabase/maintenance/rollback_20270103100000.sql
do $$ begin
  if to_regclass('public.external_kpi_snapshots') is not null or to_regclass('public.external_kpi_sync_state') is not null then
    raise exception 'external_kpi_* já existe; verifique a definição antes de continuar.';
  end if;
end $$;

create table public.external_kpi_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  source text not null check (source ~ '^[a-z0-9_]{1,40}$'),
  snapshot_id text not null check (length(snapshot_id) between 1 and 80),
  generated_at timestamptz not null,
  period_from date not null,
  period_to date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  timezone text not null,
  metrics jsonb not null check (jsonb_typeof(metrics) = 'array'),
  fetched_at timestamptz not null default now(),
  constraint external_kpi_snapshots_period_check check (period_to >= period_from),
  constraint external_kpi_snapshots_unique unique (organization_id, source, snapshot_id)  -- idempotência
);
create index external_kpi_snapshots_latest_idx on public.external_kpi_snapshots (organization_id, source, generated_at desc);

create table public.external_kpi_sync_state (
  organization_id uuid not null references public.organizations (id),
  source text not null check (source ~ '^[a-z0-9_]{1,40}$'),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{1,64}$'),
  primary key (organization_id, source)
);

alter table public.external_kpi_snapshots enable row level security;
alter table public.external_kpi_sync_state enable row level security;
revoke all on public.external_kpi_snapshots, public.external_kpi_sync_state from anon, authenticated;
grant select on public.external_kpi_snapshots, public.external_kpi_sync_state to authenticated;
grant all on public.external_kpi_snapshots, public.external_kpi_sync_state to service_role;

create policy external_kpi_snapshots_exec_read on public.external_kpi_snapshots
  for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy external_kpi_sync_state_exec_read on public.external_kpi_sync_state
  for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
-- Pós-validação: select relname, relrowsecurity from pg_class where relname like 'external_kpi_%';
```


---

## 2. `20270104100000_production_task_recordings.sql` — Gravações como compromissos da Agenda vinculados à tarefa

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select to_regclass('public.production_task_recordings');
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270104100000.sql`):**
```sql
drop table if exists public.production_task_recordings;
```

**SQL:**
```sql
-- Gravação = compromisso da Agenda (appointments) vinculado a uma tarefa de produção.
-- Uma única fonte de verdade: o compromisso (data, hora, local, responsável, participantes).
-- production_tasks.capture_date continua existindo e é mantida em sincronia pelo app.
-- Tabela de vínculo (não altera RPCs/tabelas existentes). Participantes NÃO precisam de e-mail
-- (appointment_attendees referencia perfis internos).
-- Pré-validação: select to_regclass('public.production_task_recordings');  -- deve ser nulo
-- Recuperação: supabase/maintenance/rollback_20270104100000.sql
do $$ begin
  if to_regclass('public.production_task_recordings') is not null then
    raise exception 'production_task_recordings já existe; verifique antes de continuar.';
  end if;
end $$;

create table public.production_task_recordings (
  appointment_id uuid primary key,
  production_task_id uuid not null,
  organization_id uuid not null references public.organizations (id),
  created_at timestamptz not null default now(),
  constraint ptr_appointment_same_org foreign key (appointment_id, organization_id)
    references public.appointments (id, organization_id) on delete cascade,
  constraint ptr_task_same_org foreign key (production_task_id, organization_id)
    references public.production_tasks (id, organization_id)
);
create index ptr_task_idx on public.production_task_recordings (production_task_id);

alter table public.production_task_recordings enable row level security;
revoke all on public.production_task_recordings from anon, authenticated;
grant select, insert, delete on public.production_task_recordings to authenticated;
grant all on public.production_task_recordings to service_role;
create policy ptr_select_own_org on public.production_task_recordings for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy ptr_insert_own_org on public.production_task_recordings for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy ptr_delete_own_org on public.production_task_recordings for delete to authenticated
  using (organization_id = public.current_profile_organization_id());
-- Pós-validação: select relrowsecurity from pg_class where relname='production_task_recordings';
```


---

## 3. `20270105100000_meta_value_mode_first_payment.sql` — Meta: modo de valor FIRST_PAYMENT (rodar SOZINHA)

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select unnest(enum_range(null::public.meta_conversion_value_mode));  -- depois deve listar FIRST_PAYMENT
```

**Recuperação:** valores de enum não são removíveis; para desfazer o efeito, basta não selecionar `FIRST_PAYMENT` em Configurações → Integrações → Meta (o código volta ao comportamento MRR/TCV).

**SQL:**
```sql
-- Novo modo de valor da conversão Meta: FIRST_PAYMENT = valor do primeiro pagamento
-- confirmado do cliente (o negócio fechado deixa de reportar Purchase com o TCV).
-- ALTER TYPE ... ADD VALUE não pode ser usado na mesma transação em que o valor é
-- referenciado: execute este arquivo SOZINHO (uma execução no SQL Editor).
-- Pré-validação: select unnest(enum_range(null::public.meta_conversion_value_mode));  -- MRR, TCV
-- Recuperação: valores de enum não são removíveis; basta não selecionar FIRST_PAYMENT.
alter type public.meta_conversion_value_mode add value if not exists 'FIRST_PAYMENT';
```


---

## 4. `20270106100000_client_service_changes.sql` — Encerrar serviço / alterar valor com histórico

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select proname from pg_proc where proname in ('end_client_service','change_client_service_amount');  -- 2 linhas depois
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270106100000.sql`):**
```sql
drop function if exists public.change_client_service_amount(uuid, numeric, date, text);
drop function if exists public.end_client_service(uuid, date, text);
drop table if exists public.client_service_events;
```

**SQL:**
```sql
-- Gestão de serviços durante o relacionamento: encerrar e alterar valor SEM sobrescrever
-- histórico. Alterar valor encerra a linha atual no dia anterior e cria uma nova linha
-- (novo valor a partir da data de vigência) — MRR por datas continua correto e a linha
-- antiga nunca muda de valor. Cada operação gera um evento auditável.
-- Efeitos: não cancela nem altera cobranças (receivables) já geradas; contratos assinados
-- não são modificados (registre aditivo em Contratos). Execute 1x.
-- Pré-validação: select to_regclass('public.client_service_events');  -- nulo
-- Recuperação: supabase/maintenance/rollback_20270106100000.sql
do $$ begin
  if to_regclass('public.client_service_events') is not null then
    raise exception 'client_service_events já existe; verifique antes de continuar.';
  end if;
end $$;

create table public.client_service_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,
  client_service_id uuid not null,
  related_service_id uuid,            -- nova linha criada por CHANGE_AMOUNT
  action text not null check (action in ('ENDED','AMOUNT_CHANGED')),
  old_amount numeric(14,2),
  new_amount numeric(14,2),
  effective_on date not null,
  reason text check (reason is null or length(reason) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint cse_service_same_org foreign key (client_service_id, organization_id) references public.client_services (id, organization_id),
  constraint cse_client_same_org foreign key (client_id, organization_id) references public.clients (id, organization_id)
);
create index cse_service_idx on public.client_service_events (client_service_id, created_at desc);
alter table public.client_service_events enable row level security;
revoke all on public.client_service_events from anon, authenticated;
grant select, insert on public.client_service_events to authenticated;
grant all on public.client_service_events to service_role;
create policy cse_select_own_org on public.client_service_events for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy cse_insert_own_org on public.client_service_events for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());

create or replace function public.end_client_service(p_service_id uuid, p_effective date, p_reason text default null)
returns public.client_services language plpgsql security invoker set search_path = public as $$
declare s public.client_services;
begin
  select * into s from public.client_services where id = p_service_id for update;
  if s.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if s.ends_at is not null and s.ends_at <= p_effective then raise exception 'QARVON_ALREADY_ENDED'; end if;
  if s.starts_at is not null and p_effective < s.starts_at then raise exception 'QARVON_INVALID_DATE'; end if;
  update public.client_services
     set ends_at = p_effective, active = (p_effective > current_date)
   where id = s.id returning * into s;
  insert into public.client_service_events (organization_id, client_id, client_service_id, action, old_amount, effective_on, reason)
    values (s.organization_id, s.client_id, s.id, 'ENDED', s.amount, p_effective, p_reason);
  return s;
end $$;

create or replace function public.change_client_service_amount(p_service_id uuid, p_new_amount numeric, p_effective date, p_reason text default null)
returns public.client_services language plpgsql security invoker set search_path = public as $$
declare old public.client_services; fresh public.client_services;
begin
  if p_new_amount is null or p_new_amount < 0 then raise exception 'QARVON_INVALID_AMOUNT'; end if;
  select * into old from public.client_services where id = p_service_id for update;
  if old.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if old.ends_at is not null and old.ends_at < p_effective then raise exception 'QARVON_ALREADY_ENDED'; end if;
  if old.starts_at is not null and p_effective <= old.starts_at then raise exception 'QARVON_INVALID_DATE'; end if;
  if old.amount = p_new_amount then raise exception 'QARVON_NO_CHANGE'; end if;

  update public.client_services set ends_at = p_effective - 1, active = ((p_effective - 1) >= current_date) where id = old.id;
  insert into public.client_services (organization_id, client_id, service_type_id, contracting_model, billing_type, amount, recurrence, due_day, starts_at, ends_at, active)
    values (old.organization_id, old.client_id, old.service_type_id, old.contracting_model, old.billing_type, p_new_amount, old.recurrence, old.due_day, p_effective, old.ends_at, true)
    returning * into fresh;
  insert into public.client_service_events (organization_id, client_id, client_service_id, related_service_id, action, old_amount, new_amount, effective_on, reason)
    values (old.organization_id, old.client_id, old.id, fresh.id, 'AMOUNT_CHANGED', old.amount, p_new_amount, p_effective, p_reason);
  return fresh;
end $$;

revoke all on function public.end_client_service(uuid, date, text), public.change_client_service_amount(uuid, numeric, date, text) from public, anon;
grant execute on function public.end_client_service(uuid, date, text), public.change_client_service_amount(uuid, numeric, date, text) to authenticated;
-- Pós-validação: select proname from pg_proc where proname in ('end_client_service','change_client_service_amount');
```


---

## 5. `20270107100000_contract_amendments.sql` — Aditivos de contrato numerados (depende da anterior)

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select proname from pg_proc where proname='register_contract_amendment';  -- 1 linha depois
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270107100000.sql`):**
```sql
drop function if exists public.register_contract_amendment(uuid, text, date, text, uuid, numeric, date);
drop table if exists public.contract_amendments;
```

**SQL:**
```sql
-- Aditivos de contrato: toda alteração de um contrato ATIVO (valor de serviço, encerramento
-- de serviço, inclusão de serviço, prorrogação) passa a ser um registro numerado e imutável;
-- os valores originais continuam no histórico (client_service_events, linhas de vigência).
-- Não gera nem cancela cobranças (receivables) já existentes: o financeiro usa a nova vigência
-- nas próximas gerações. Depende de 20270106100000_client_service_changes.sql.
-- Pré-validação: select to_regclass('public.contract_amendments');  -- nulo; e as funções end_client_service/change_client_service_amount devem existir.
-- Recuperação: supabase/maintenance/rollback_20270107100000.sql
do $$ begin
  if to_regclass('public.contract_amendments') is not null then raise exception 'contract_amendments já existe.'; end if;
  if to_regprocedure('public.change_client_service_amount(uuid,numeric,date,text)') is null then
    raise exception 'Aplique antes 20270106100000_client_service_changes.sql';
  end if;
end $$;

create table public.contract_amendments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  number integer not null check (number > 0),
  kind text not null check (kind in ('AMOUNT_CHANGE','SERVICE_END','SERVICE_ADD','TERM_EXTENSION')),
  effective_on date not null,
  client_service_id uuid,
  old_value jsonb,
  new_value jsonb,
  description text not null check (length(trim(description)) > 0 and length(description) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint contract_amendments_number_key unique (contract_id, number),
  constraint ca_contract_same_org foreign key (contract_id, organization_id) references public.contracts (id, organization_id)
);
alter table public.contract_amendments enable row level security;
revoke all on public.contract_amendments from anon, authenticated;
grant select on public.contract_amendments to authenticated;   -- escrita só pela função abaixo
grant all on public.contract_amendments to service_role;
create policy ca_select_own_org on public.contract_amendments for select to authenticated
  using (organization_id = public.current_profile_organization_id());

create or replace function public.register_contract_amendment(
  p_contract_id uuid, p_kind text, p_effective date, p_description text,
  p_client_service_id uuid default null, p_new_amount numeric default null, p_new_ends_at date default null)
returns public.contract_amendments language plpgsql security definer set search_path = public as $$
declare c public.contracts; s public.client_services; a public.contract_amendments; n integer; v_old jsonb; v_new jsonb; v_service uuid := p_client_service_id;
begin
  -- SECURITY DEFINER: a autorização é explícita (a tabela não aceita escrita direta).
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  select * into c from public.contracts where id = p_contract_id and organization_id = public.current_profile_organization_id() for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if c.status <> 'ACTIVE' then raise exception 'QARVON_CONTRACT_NOT_ACTIVE'; end if;

  if p_kind in ('AMOUNT_CHANGE','SERVICE_END','SERVICE_ADD') then
    if v_service is null then raise exception 'QARVON_SERVICE_REQUIRED'; end if;
    select * into s from public.client_services where id = v_service and organization_id = c.organization_id;
    if s.id is null or s.client_id <> c.client_id then raise exception 'QARVON_NOT_FOUND'; end if;
  end if;

  if p_kind = 'AMOUNT_CHANGE' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('amount', s.amount);
    -- cria nova linha de vigência; o aditivo passa a apontar para ela
    select id into v_service from public.change_client_service_amount(s.id, p_new_amount, p_effective, 'Aditivo: ' || p_description);
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, v_service);
    v_new := jsonb_build_object('amount', p_new_amount, 'client_service_id', v_service);
  elsif p_kind = 'SERVICE_END' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('ends_at', s.ends_at);
    perform public.end_client_service(s.id, p_effective, 'Aditivo: ' || p_description);
    v_new := jsonb_build_object('ends_at', p_effective);
  elsif p_kind = 'SERVICE_ADD' then
    if exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_ALREADY_IN_CONTRACT'; end if;
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, s.id);
    v_old := null; v_new := jsonb_build_object('client_service_id', s.id, 'amount', s.amount);
  elsif p_kind = 'TERM_EXTENSION' then
    if p_new_ends_at is null or (c.ends_at is not null and p_new_ends_at <= c.ends_at) then raise exception 'QARVON_INVALID_DATE'; end if;
    v_old := jsonb_build_object('ends_at', c.ends_at);
    update public.contracts set ends_at = p_new_ends_at where id = c.id;
    v_new := jsonb_build_object('ends_at', p_new_ends_at);
  else
    raise exception 'QARVON_INVALID_KIND';
  end if;

  select coalesce(max(number), 0) + 1 into n from public.contract_amendments where contract_id = c.id;
  insert into public.contract_amendments (organization_id, contract_id, number, kind, effective_on, client_service_id, old_value, new_value, description)
    values (c.organization_id, c.id, n, p_kind, p_effective, p_client_service_id, v_old, v_new, p_description)
    returning * into a;
  return a;
end $$;
revoke all on function public.register_contract_amendment(uuid, text, date, text, uuid, numeric, date) from public, anon;
grant execute on function public.register_contract_amendment(uuid, text, date, text, uuid, numeric, date) to authenticated;
-- Pós-validação: select proname from pg_proc where proname='register_contract_amendment';
```


---

## 6. `20270108100000_form_meta_events.sql` — Idempotência dos eventos Lead/QualifiedLead/Schedule da Meta

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select to_regclass('public.form_meta_events');
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270108100000.sql`):**
```sql
drop table if exists public.form_meta_events;
```

**SQL:**
```sql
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
```


---

## 7. `20270109100000_cockpit_indicator_snapshots.sql` — Histórico diário dos indicadores do cockpit

**Pré-validação:** veja os comentários iniciais do SQL (a própria migration aborta com mensagem se o objeto já existir ou se a dependência faltar).

**Pós-validação:**
```sql
select to_regclass('public.cockpit_indicator_snapshots');
```

**Recuperação (rollback, `supabase/maintenance/rollback_20270109100000.sql`):**
```sql
drop table if exists public.cockpit_indicator_snapshots;
```

**SQL:**
```sql
-- Histórico dos indicadores internos do cockpit: uma fotografia por (dia, período, indicador).
-- Guarda valor (nulo = sem dado, nunca zero), estado de confiabilidade, fonte e definição
-- do momento — assim a tendência não muda quando a regra de cálculo mudar depois.
-- Escrita pelo próprio executivo ao abrir o cockpit (idempotente); leitura só executivo.
-- Pré-validação: select to_regclass('public.cockpit_indicator_snapshots');  -- nulo; has_executive_access() deve existir.
-- Recuperação: supabase/maintenance/rollback_20270109100000.sql
do $$ begin
  if to_regclass('public.cockpit_indicator_snapshots') is not null then raise exception 'cockpit_indicator_snapshots já existe.'; end if;
  if to_regprocedure('public.has_executive_access()') is null then raise exception 'has_executive_access() ausente (migrations do cockpit).'; end if;
end $$;

create table public.cockpit_indicator_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  snapshot_date date not null,
  period_key text not null check (length(period_key) <= 40),
  indicator_key text not null check (length(indicator_key) <= 80),
  label text not null,
  value numeric,                       -- nulo = sem dado confiável
  unit text not null check (unit in ('money','count','percent')),
  status text not null check (status in ('OK','PARTIAL','STALE','UNAVAILABLE')),
  source text,
  definition text,
  created_at timestamptz not null default now(),
  constraint cockpit_snapshots_unique unique (organization_id, snapshot_date, period_key, indicator_key)
);
create index cockpit_snapshots_lookup on public.cockpit_indicator_snapshots (organization_id, indicator_key, snapshot_date desc);
alter table public.cockpit_indicator_snapshots enable row level security;
revoke all on public.cockpit_indicator_snapshots from anon, authenticated;
grant select, insert, update on public.cockpit_indicator_snapshots to authenticated;
grant all on public.cockpit_indicator_snapshots to service_role;
create policy cockpit_snapshots_select on public.cockpit_indicator_snapshots for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy cockpit_snapshots_insert on public.cockpit_indicator_snapshots for insert to authenticated
  with check (organization_id = public.current_profile_organization_id() and public.has_executive_access());
create policy cockpit_snapshots_update on public.cockpit_indicator_snapshots for update to authenticated
  using (organization_id = public.current_profile_organization_id() and public.has_executive_access())
  with check (organization_id = public.current_profile_organization_id() and public.has_executive_access());
-- Pós-validação: select count(*) from public.cockpit_indicator_snapshots;  -- 0 até o primeiro acesso ao cockpit
```

---

## 8. `20270111100000_lead_history_protection.sql` — Proteção do histórico comercial + exclusão auditada de lead

**Pós-validação:**
```sql
select has_table_privilege('authenticated','public.lead_stage_history','delete');  -- false
select to_regclass('public.lead_deletion_audit');
```
**Recuperação (`supabase/maintenance/rollback_20270111100000.sql`):**
```sql
drop function if exists public.delete_lead_permanently(uuid, text);
grant delete on public.lead_stage_history, public.lead_activities, public.lead_submissions, public.lead_attribution,
  public.deals, public.conversion_events, public.leads to authenticated;
-- get_lead_deletion_blockers mantém a versão ampliada (compatível); lead_deletion_audit é preservada de propósito.
```
**SQL:**
```sql
-- Proteção do histórico comercial: ninguém exclui diretamente (via API) histórico de etapas,
-- atividades, submissões, atribuição, negócios (WON/LOST) ou eventos de conversão. A exclusão
-- de um lead passa a ser um único fluxo autorizado e auditado (delete_lead_permanently):
-- só ADMIN, só sem negócio/proposta/compromisso/agendamento/sessão de formulário/calculadora,
-- com motivo obrigatório e registro em lead_deletion_audit (sem dados pessoais: só ids e contagens).
-- Pré-validação: select to_regclass('public.lead_deletion_audit');  -- nulo
-- Recuperação: supabase/maintenance/rollback_20270111100000.sql (restaura os grants/policies de DELETE).
do $$ begin
  if to_regclass('public.lead_deletion_audit') is not null then raise exception 'lead_deletion_audit já existe.'; end if;
end $$;

create table public.lead_deletion_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lead_id uuid not null,                 -- sem FK: o lead deixa de existir
  deleted_by uuid default auth.uid(),
  reason text not null check (length(trim(reason)) between 3 and 500),
  purged jsonb not null default '{}'::jsonb,   -- contagens por tabela
  created_at timestamptz not null default now()
);
alter table public.lead_deletion_audit enable row level security;
revoke all on public.lead_deletion_audit from anon, authenticated;
grant select on public.lead_deletion_audit to authenticated;
grant all on public.lead_deletion_audit to service_role;
create policy lead_deletion_audit_select on public.lead_deletion_audit for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

-- 1) Sem DELETE direto no histórico comercial nem em leads (a policy deixa de ser alcançável).
revoke delete on public.lead_stage_history, public.lead_activities, public.lead_submissions, public.lead_attribution,
  public.deals, public.conversion_events, public.leads from authenticated, anon;

-- 2) Bloqueios (inclui sessões de formulário/calculadora/simulações/eventos Meta, que também referenciam o lead).
create or replace function public.get_lead_deletion_blockers(p_lead_id uuid)
returns table(reason text, blocking_count bigint) language sql stable set search_path = '' as $$
  select 'deals', count(*) from public.deals where lead_id = p_lead_id
  union all select 'proposals', count(*) from public.proposals where lead_id = p_lead_id
  union all select 'appointments', count(*) from public.appointments where lead_id = p_lead_id
  union all select 'public_booking_links', count(*) from public.public_booking_links where lead_id = p_lead_id
  union all select 'form_sessions', count(*) from public.form_sessions where lead_id = p_lead_id
  union all select 'calc_sessions', count(*) from public.calc_sessions where lead_id = p_lead_id
  union all select 'growth_simulations', count(*) from public.growth_simulations where lead_id = p_lead_id
  union all select 'form_meta_events', count(*) from public.form_meta_events where lead_id = p_lead_id
$$;

-- 3) Único fluxo de exclusão: remove o histórico PRÓPRIO do lead e o lead, com auditoria.
create or replace function public.delete_lead_permanently(p_lead_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare l public.leads; n_hist int; n_act int; n_attr int; n_sub int;
begin
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'QARVON_REASON_REQUIRED'; end if;
  select * into l from public.leads where id = p_lead_id and organization_id = public.current_profile_organization_id() for update;
  if l.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if exists (select 1 from public.get_lead_deletion_blockers(p_lead_id) b where b.blocking_count > 0) then raise exception 'QARVON_HAS_DEPENDENCIES'; end if;

  delete from public.lead_attribution where submission_id in (select id from public.lead_submissions where lead_id = p_lead_id); get diagnostics n_attr = row_count;
  delete from public.lead_submissions where lead_id = p_lead_id; get diagnostics n_sub = row_count;
  delete from public.lead_activities where lead_id = p_lead_id; get diagnostics n_act = row_count;
  delete from public.lead_stage_history where lead_id = p_lead_id; get diagnostics n_hist = row_count;
  delete from public.leads where id = p_lead_id;
  insert into public.lead_deletion_audit (organization_id, lead_id, reason, purged)
    values (l.organization_id, p_lead_id, trim(p_reason), jsonb_build_object('stage_history', n_hist, 'activities', n_act, 'submissions', n_sub, 'attribution', n_attr));
end $$;
revoke all on function public.delete_lead_permanently(uuid, text) from public, anon;
grant execute on function public.delete_lead_permanently(uuid, text) to authenticated;
-- Pós-validação: select has_table_privilege('authenticated','public.lead_stage_history','delete');  -- false
```

---

## 9. `20270112100000_amendment_contract_value.sql` — Aditivos refletem no valor mensal do contrato (depende da 20270107)

**Pós-validação:**
```sql
select column_name from information_schema.columns where table_name='contract_amendments' and column_name in ('monthly_delta','applied_at');  -- 2 linhas
```
**Recuperação (`supabase/maintenance/rollback_20270112100000.sql`):**
```sql
-- Reverte a função ao comportamento da 20270107 e remove as colunas (valores já aplicados em contracts.monthly_value NÃO são desfeitos automaticamente).
-- Antes: select number, monthly_delta, applied_at from public.contract_amendments where applied_at is not null;
drop function if exists public.apply_due_contract_amendments();
drop function if exists public.apply_one_amendment(uuid);
-- Reaplique a definição de register_contract_amendment de 20270107100000_contract_amendments.sql, depois:
alter table public.contract_amendments drop column if exists monthly_delta, drop column if exists applied_at;
```
**SQL:**
```sql
-- Aditivos passam a refletir no valor mensal do contrato (MRR por contrato RECORRENTE):
-- cada aditivo guarda a variação mensal (monthly_delta) e é APLICADO em contracts.monthly_value
-- na data de vigência (imediatamente se já vigente; senão por apply_due_contract_amendments(),
-- idempotente, chamada ao abrir o contrato/cockpit). Nenhum valor histórico é sobrescrito: a
-- variação fica registrada no aditivo. Depende de 20270107100000_contract_amendments.sql.
-- Pré-validação: select column_name from information_schema.columns where table_name='contract_amendments' and column_name='monthly_delta';  -- vazio
-- Recuperação: supabase/maintenance/rollback_20270112100000.sql
do $$ begin
  if to_regclass('public.contract_amendments') is null then raise exception 'Aplique antes 20270107100000_contract_amendments.sql'; end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='contract_amendments' and column_name='monthly_delta') then raise exception 'monthly_delta já existe.'; end if;
end $$;

alter table public.contract_amendments add column monthly_delta numeric(14,2) not null default 0, add column applied_at timestamptz;

create or replace function public.apply_one_amendment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.contract_amendments;
begin
  select * into a from public.contract_amendments where id = p_id and applied_at is null for update;
  if a.id is null then return; end if;
  if a.monthly_delta <> 0 then
    update public.contracts set monthly_value = greatest(coalesce(monthly_value, 0) + a.monthly_delta, 0)
     where id = a.contract_id and billing_type = 'RECURRING';
  end if;
  update public.contract_amendments set applied_at = now() where id = a.id;
end $$;
revoke all on function public.apply_one_amendment(uuid) from public, anon, authenticated;

create or replace function public.apply_due_contract_amendments()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in select id from public.contract_amendments
            where applied_at is null and effective_on <= v_today
              and organization_id = public.current_profile_organization_id() order by effective_on, number loop
    perform public.apply_one_amendment(r.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.apply_due_contract_amendments() from public, anon;
grant execute on function public.apply_due_contract_amendments() to authenticated;

create or replace function public.register_contract_amendment(
  p_contract_id uuid, p_kind text, p_effective date, p_description text,
  p_client_service_id uuid default null, p_new_amount numeric default null, p_new_ends_at date default null)
returns public.contract_amendments language plpgsql security definer set search_path = public as $$
declare v_delta numeric := 0; v_today date := (now() at time zone 'America/Sao_Paulo')::date; c public.contracts; s public.client_services; a public.contract_amendments; n integer; v_old jsonb; v_new jsonb; v_service uuid := p_client_service_id;
begin
  -- SECURITY DEFINER: a autorização é explícita (a tabela não aceita escrita direta).
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  select * into c from public.contracts where id = p_contract_id and organization_id = public.current_profile_organization_id() for update;
  if c.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if c.status <> 'ACTIVE' then raise exception 'QARVON_CONTRACT_NOT_ACTIVE'; end if;

  if p_kind in ('AMOUNT_CHANGE','SERVICE_END','SERVICE_ADD') then
    if v_service is null then raise exception 'QARVON_SERVICE_REQUIRED'; end if;
    select * into s from public.client_services where id = v_service and organization_id = c.organization_id;
    if s.id is null or s.client_id <> c.client_id then raise exception 'QARVON_NOT_FOUND'; end if;
  end if;

  if p_kind = 'AMOUNT_CHANGE' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('amount', s.amount);
    -- cria nova linha de vigência; o aditivo passa a apontar para ela
    select id into v_service from public.change_client_service_amount(s.id, p_new_amount, p_effective, 'Aditivo: ' || p_description);
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, v_service);
    v_new := jsonb_build_object('amount', p_new_amount, 'client_service_id', v_service);
    if s.billing_type = 'RECURRING' then v_delta := p_new_amount - s.amount; end if;
  elsif p_kind = 'SERVICE_END' then
    if not exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_NOT_IN_CONTRACT'; end if;
    v_old := jsonb_build_object('ends_at', s.ends_at);
    perform public.end_client_service(s.id, p_effective, 'Aditivo: ' || p_description);
    v_new := jsonb_build_object('ends_at', p_effective);
    if s.billing_type = 'RECURRING' then v_delta := -s.amount; end if;
  elsif p_kind = 'SERVICE_ADD' then
    if exists (select 1 from public.contract_services where contract_id = c.id and client_service_id = s.id) then raise exception 'QARVON_SERVICE_ALREADY_IN_CONTRACT'; end if;
    insert into public.contract_services (organization_id, contract_id, client_service_id) values (c.organization_id, c.id, s.id);
    v_old := null; v_new := jsonb_build_object('client_service_id', s.id, 'amount', s.amount);
    if s.billing_type = 'RECURRING' then v_delta := s.amount; end if;
  elsif p_kind = 'TERM_EXTENSION' then
    if p_new_ends_at is null or (c.ends_at is not null and p_new_ends_at <= c.ends_at) then raise exception 'QARVON_INVALID_DATE'; end if;
    v_old := jsonb_build_object('ends_at', c.ends_at);
    update public.contracts set ends_at = p_new_ends_at where id = c.id;
    v_new := jsonb_build_object('ends_at', p_new_ends_at);
  else
    raise exception 'QARVON_INVALID_KIND';
  end if;

  select coalesce(max(number), 0) + 1 into n from public.contract_amendments where contract_id = c.id;
  insert into public.contract_amendments (organization_id, contract_id, number, kind, effective_on, client_service_id, old_value, new_value, description, monthly_delta)
    values (c.organization_id, c.id, n, p_kind, p_effective, p_client_service_id, v_old, v_new, p_description, v_delta)
    returning * into a;
  -- vigência já iniciada: aplica agora; futura: apply_due_contract_amendments() aplica no dia
  if p_effective <= v_today then
    perform public.apply_one_amendment(a.id);
    select * into a from public.contract_amendments where id = a.id;
  end if;
  return a;
end $$;
```

---

> `20270110100000_native_booking.sql` (agendamento nativo) pertence ao trabalho de agendamento, documentado em `14-agendamento-nativo.md`; aplique-a na ordem numérica entre a 20270109 e a 20270111.
