-- Sincronização Meta retomável. A linha de sync_log passa a ser o TRABALHO (pode durar várias execuções):
-- fila de lotes persistida (state), reserva com prazo (lease) renovada por heartbeat, token que impede um
-- processo antigo de gravar, e gravação dos dados + ponto de retomada na MESMA transação.
-- Aditiva, exceto a troca do índice de "uma RUNNING por conta" por "uma aberta por conta e tipo".
-- Aplicar ANTES do deploy do código. Transação única e REAPLICÁVEL: falhou, nada fica; rodou de novo, nada muda.
-- Recuperação: ao fim do arquivo. Diagnóstico: supabase/maintenance/16_diagnostico_migrations_20270116.sql

begin;

-- Conferência antes de mexer em qualquer coisa. sync_log é criada pela 20261204101000 (+ 20261204120000). Se ela não
-- existe, o mais provável é o SQL estar no banco errado; o histórico NUNCA é substituído por uma tabela vazia sem
-- decisão explícita.
do $preflight$
declare v_found text;
begin
  if to_regclass('public.ad_accounts') is null then
    raise exception 'QARVON: public.ad_accounts não existe. Este não parece ser o banco usado pelo OS; nada foi alterado.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ad_accounts' and column_name = 'sync_requested_at') then
    raise exception 'QARVON: falta ad_accounts.sync_requested_at (migration 20270113110000); nada foi alterado.';
  end if;
  if to_regclass('public.sync_log') is null then
    select string_agg(n.nspname || '.' || c.relname, ', ') into v_found
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema')
        and (c.relname in ('sync_log','sync_logs') or 4 = (select count(*) from pg_attribute a where a.attrelid = c.oid
             and not a.attisdropped and a.attname in ('ad_account_id','status','started_at','finished_at')));
    if v_found is not null then
      raise exception 'QARVON: public.sync_log não existe, mas há histórico em: %. Não crie outra tabela; envie esse nome para análise. Nada foi alterado.', v_found;
    end if;
    if coalesce(current_setting('qarvon.criar_sync_log', true), '') <> 'sim' then
      raise exception 'QARVON: public.sync_log não existe neste banco. Rode o diagnóstico 16 e confirme que é o banco do OS. Para criá-la mesmo assim, execute antes: set qarvon.criar_sync_log = ''sim''; Nada foi alterado.';
    end if;
  end if;
end $preflight$;

-- Só tem efeito quando a tabela não existe (criação confirmada acima): mesma definição da 20261204101000.
create table if not exists public.sync_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ad_account_id uuid not null,
  status text not null check (status in ('RUNNING', 'SUCCESS', 'FAILED')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  constraint sync_log_finished_after_started check (finished_at is null or finished_at >= started_at),
  constraint sync_log_finished_requires_terminal_status
    check ((status = 'RUNNING' and finished_at is null) or (status <> 'RUNNING' and finished_at is not null)),
  constraint sync_log_ad_account_same_organization
    foreign key (ad_account_id, organization_id) references public.ad_accounts (id, organization_id)
);
create index if not exists sync_log_ad_account_id_started_at_idx on public.sync_log (ad_account_id, started_at desc);
alter table public.sync_log enable row level security;
do $policy$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sync_log' and policyname = 'sync_log_select_own_org') then
    create policy sync_log_select_own_org on public.sync_log for select to authenticated
      using (organization_id = public.current_profile_organization_id());
  end if;
end $policy$;
grant select on public.sync_log to authenticated;
grant all on public.sync_log to service_role;

-- Colunas de progresso da 20261204120000, caso faltem.
alter table public.sync_log add column if not exists chunks_total integer, add column if not exists chunks_completed integer;
do $progress$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.sync_log'::regclass and conname = 'sync_log_chunks_progress_valid') then
    alter table public.sync_log add constraint sync_log_chunks_progress_valid check (
      (chunks_total is null and chunks_completed is null)
      or (chunks_total is not null and chunks_completed is not null and chunks_completed >= 0 and chunks_completed <= chunks_total));
  end if;
end $progress$;

alter table public.sync_log
  add column if not exists kind text not null default 'INCREMENTAL' check (kind in ('INCREMENTAL', 'HISTORICAL')),
  add column if not exists range_since date,
  add column if not exists range_until date,
  add column if not exists state jsonb,
  add column if not exists lease_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists heartbeat_at timestamptz,
  add column if not exists attempts integer not null default 0,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists last_error text,
  add column if not exists diagnostic_id uuid not null default gen_random_uuid();

-- Período cujos dados foram efetivamente gravados (nunca avança sobre um intervalo que falhou).
alter table public.ad_accounts
  add column if not exists synced_since date,
  add column if not exists synced_until date;

-- Execuções antigas presas não têm fila para retomar. Só na PRIMEIRA aplicação (o índice antigo ainda existe): numa
-- reaplicação, execuções longas do código novo não podem ser encerradas. O histórico é preservado.
do $legacy$
begin
  if to_regclass('public.sync_log_one_open_per_account_kind') is null then
    update public.sync_log set status = 'FAILED', finished_at = greatest(now(), started_at),
      error = 'Sincronização anterior não concluída (encerrada na atualização do sistema).'
      where status = 'RUNNING' and started_at < now() - interval '30 minutes';
  end if;
end $legacy$;

drop index if exists public.sync_log_one_running_per_ad_account;
create unique index if not exists sync_log_one_open_per_account_kind on public.sync_log (ad_account_id, kind) where status = 'RUNNING';
create index if not exists sync_log_open_idx on public.sync_log (next_attempt_at) where status = 'RUNNING';

-- Reserva uma execução. Só uma por CONTA de cada vez; só quando não há reserva viva nem espera pendente.
-- Reserva vencida = processo morto (reinício, falta de memória): conta como tentativa.
create or replace function public.meta_sync_claim(p_run uuid, p_lease_seconds integer)
returns setof public.sync_log language plpgsql security definer set search_path = ''
as $$
declare v public.sync_log;
begin
  select * into v from public.sync_log where id = p_run;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('meta-sync:' || v.ad_account_id::text, 0));
  select * into v from public.sync_log where id = p_run for update;
  if v.status <> 'RUNNING' or coalesce(v.lease_expires_at > now(), false) or coalesce(v.next_attempt_at > now(), false) then return; end if;
  if exists (select 1 from public.sync_log o where o.ad_account_id = v.ad_account_id and o.id <> v.id
             and o.status = 'RUNNING' and o.lease_expires_at > now()) then return; end if;
  return query update public.sync_log set
      attempts = attempts + case when lease_token is null then 0 else 1 end,
      last_error = case when lease_token is null then last_error else 'A execução anterior foi interrompida antes de concluir o lote; retomando do último ponto gravado.' end,
      lease_token = gen_random_uuid(), lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      heartbeat_at = now(), next_attempt_at = null
    where id = p_run returning *;
end $$;

create or replace function public.meta_sync_heartbeat(p_run uuid, p_token uuid, p_lease_seconds integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.sync_log set heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => p_lease_seconds)
    where id = p_run and lease_token = p_token and status = 'RUNNING';
  return found;
end $$;

-- Grava um lote e (quando p_state vem) avança o ponto de retomada, atomicamente. Devolve false, sem gravar nada,
-- para quem já não é dono da execução. Ids internos resolvidos aqui (sem o limite de linhas da API).
create or replace function public.meta_sync_commit(
  p_run uuid, p_token uuid, p_entity text, p_rows jsonb, p_state jsonb,
  p_completed integer, p_total integer, p_synced_since date, p_synced_until date, p_lease_seconds integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v public.sync_log; v_org uuid; v_acc uuid; v_rows jsonb := coalesce(p_rows, '[]'::jsonb);
begin
  select * into v from public.sync_log where id = p_run for update;
  if not found or v.status <> 'RUNNING' or v.lease_token is distinct from p_token then return false; end if;
  v_org := v.organization_id; v_acc := v.ad_account_id;

  if p_entity = 'campaigns' then
    insert into public.campaigns (organization_id, ad_account_id, meta_id, name, status, objective, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, r.meta_id, r.name, r.status, r.objective, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(meta_id text, name text, status text, objective text, meta_created_time timestamptz, meta_updated_time timestamptz)
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, objective = excluded.objective,
      ad_account_id = excluded.ad_account_id, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'ad_sets' then
    insert into public.ad_sets (organization_id, ad_account_id, campaign_id, meta_id, name, status, optimization_goal, destination_type,
        promoted_custom_event_type, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, c.id, r.meta_id, r.name, r.status, r.optimization_goal, r.destination_type,
        r.promoted_custom_event_type, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(campaign_meta_id text, meta_id text, name text, status text, optimization_goal text,
        destination_type text, promoted_custom_event_type text, meta_created_time timestamptz, meta_updated_time timestamptz)
      join public.campaigns c on c.organization_id = v_org and c.ad_account_id = v_acc and c.meta_id = r.campaign_meta_id
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, campaign_id = excluded.campaign_id,
      ad_account_id = excluded.ad_account_id, optimization_goal = excluded.optimization_goal, destination_type = excluded.destination_type,
      promoted_custom_event_type = excluded.promoted_custom_event_type, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'ads' then
    insert into public.ads (organization_id, ad_account_id, ad_set_id, meta_id, name, status, meta_created_time, meta_updated_time)
      select distinct on (r.meta_id) v_org, v_acc, s.id, r.meta_id, r.name, r.status, r.meta_created_time, r.meta_updated_time
      from jsonb_to_recordset(v_rows) as r(ad_set_meta_id text, meta_id text, name text, status text, meta_created_time timestamptz, meta_updated_time timestamptz)
      join public.ad_sets s on s.organization_id = v_org and s.ad_account_id = v_acc and s.meta_id = r.ad_set_meta_id
    on conflict (organization_id, meta_id) do update set name = excluded.name, status = excluded.status, ad_set_id = excluded.ad_set_id,
      ad_account_id = excluded.ad_account_id, meta_created_time = excluded.meta_created_time, meta_updated_time = excluded.meta_updated_time;
  elsif p_entity = 'metrics' then
    insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend, impressions, clicks,
        reach, frequency, leads, conversations_started, purchases, conversion_value, add_to_cart, synced_at)
      select distinct on (r.entity_type, e.id, r.date) v_org, v_acc, r.entity_type, e.id, r.date, r.currency, r.spend, r.impressions, r.clicks,
        r.reach, r.frequency, r.leads, r.conversations_started, r.purchases, r.conversion_value, r.add_to_cart, now()
      from jsonb_to_recordset(v_rows) as r(entity_type text, entity_meta_id text, date date, currency text, spend numeric, impressions bigint,
        clicks bigint, reach bigint, frequency numeric, leads bigint, conversations_started bigint, purchases bigint, conversion_value numeric, add_to_cart bigint)
      cross join lateral (
        select v_acc as id where r.entity_type = 'AD_ACCOUNT'
        union all select c.id from public.campaigns c where r.entity_type = 'CAMPAIGN' and c.organization_id = v_org and c.ad_account_id = v_acc and c.meta_id = r.entity_meta_id
        union all select s.id from public.ad_sets s where r.entity_type = 'AD_SET' and s.organization_id = v_org and s.ad_account_id = v_acc and s.meta_id = r.entity_meta_id
        union all select a.id from public.ads a where r.entity_type = 'AD' and a.organization_id = v_org and a.ad_account_id = v_acc and a.meta_id = r.entity_meta_id
      ) e
    on conflict (organization_id, entity_type, entity_id, date) do update set currency = excluded.currency, spend = excluded.spend,
      impressions = excluded.impressions, clicks = excluded.clicks, reach = excluded.reach, frequency = excluded.frequency, leads = excluded.leads,
      conversations_started = excluded.conversations_started, purchases = excluded.purchases, conversion_value = excluded.conversion_value,
      add_to_cart = excluded.add_to_cart, synced_at = excluded.synced_at;
  elsif p_entity is not null then
    raise exception 'QARVON_INVALID_INPUT';
  end if;

  update public.sync_log set
      state = coalesce(p_state, state),
      chunks_completed = coalesce(p_completed, chunks_completed), chunks_total = coalesce(p_total, chunks_total),
      attempts = case when p_state is null then attempts else 0 end,
      last_error = case when p_state is null then last_error else null end,
      heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => p_lease_seconds)
    where id = p_run;
  if p_synced_since is not null or p_synced_until is not null then
    update public.ad_accounts set
        synced_since = least(synced_since, p_synced_since), synced_until = greatest(synced_until, p_synced_until)
      where id = v_acc and organization_id = v_org;
  end if;
  return true;
end $$;

-- Encerra a execução atual: YIELD (acabou o orçamento de tempo, continua depois), RETRY (nova tentativa agendada),
-- SUCCESS ou FAILED. A solicitação manual só é baixada quando o trabalho termina.
create or replace function public.meta_sync_release(p_run uuid, p_token uuid, p_outcome text, p_error text, p_retry_seconds integer, p_state jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v public.sync_log;
begin
  select * into v from public.sync_log where id = p_run for update;
  if not found or v.status <> 'RUNNING' or v.lease_token is distinct from p_token then return false; end if;
  if p_outcome in ('YIELD', 'RETRY') then
    update public.sync_log set lease_token = null, lease_expires_at = null, heartbeat_at = now(),
        state = coalesce(p_state, state),
        attempts = attempts + case when p_outcome = 'RETRY' then 1 else 0 end,
        last_error = case when p_outcome = 'RETRY' then left(p_error, 1000) else last_error end,
        next_attempt_at = case when p_outcome = 'RETRY' then now() + make_interval(secs => p_retry_seconds) end
      where id = p_run;
  elsif p_outcome in ('SUCCESS', 'FAILED') then
    update public.sync_log set status = p_outcome, finished_at = now(), heartbeat_at = now(), lease_token = null, lease_expires_at = null,
        next_attempt_at = null, state = coalesce(p_state, state),
        error = case when p_outcome = 'FAILED' then left(p_error, 1000) end
      where id = p_run;
    if p_outcome = 'SUCCESS' then
      update public.ad_accounts set last_synced_at = now() where id = v.ad_account_id and organization_id = v.organization_id;
    end if;
    update public.ad_accounts set sync_requested_at = null
      where id = v.ad_account_id and organization_id = v.organization_id and sync_requested_at <= v.started_at;
  else
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  return true;
end $$;

revoke all on function public.meta_sync_claim(uuid, integer), public.meta_sync_heartbeat(uuid, uuid, integer),
  public.meta_sync_commit(uuid, uuid, text, jsonb, jsonb, integer, integer, date, date, integer),
  public.meta_sync_release(uuid, uuid, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.meta_sync_claim(uuid, integer), public.meta_sync_heartbeat(uuid, uuid, integer),
  public.meta_sync_commit(uuid, uuid, text, jsonb, jsonb, integer, integer, date, date, integer),
  public.meta_sync_release(uuid, uuid, text, text, integer, jsonb) to service_role;

notify pgrst, 'reload schema';

commit;

-- Recuperação (só se o código novo for revertido; o antigo funciona com as colunas presentes):
--   update public.sync_log set status='FAILED', finished_at=now() where status='RUNNING';
--   drop index public.sync_log_one_open_per_account_kind;
--   create unique index sync_log_one_running_per_ad_account on public.sync_log (ad_account_id) where status='RUNNING';
