-- C3 — Growth Calculator pública (calculadora.qarvon.com): configuração, aprovação de benchmarks, sessões, eventos, relatório e analytics.
-- Aditiva. A organização é SEMPRE derivada da configuração pública habilitada (no máximo uma no sistema); nunca vem do visitante.

alter table public.growth_benchmarks
  add column public_approved boolean not null default false, add column public_approved_at timestamptz, add column public_approved_by uuid,
  add constraint growth_benchmarks_public_rules check (not public_approved or (not is_demo and origin_class <> 'OS_B2B_ACQUISITION' and archived_at is null and currency = 'BRL'));

create or replace function public.archive_growth_benchmark(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid;
begin
  update public.growth_benchmarks set archived_at = case when p_archived then now() else null end, updated_at = now(),
    public_approved = case when p_archived then false else public_approved end where id = p_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

create or replace function public.set_growth_benchmark_public(p_id uuid, p_approved boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_a jsonb := public._growth_actor(true);
begin
  begin
    update public.growth_benchmarks set public_approved = p_approved, public_approved_at = case when p_approved then now() end,
      public_approved_by = case when p_approved then (v_a->>'user')::uuid end, updated_at = now()
      where id = p_id and organization_id = (v_a->>'org')::uuid;
  exception when check_violation then raise exception 'QARVON_INVALID_INPUT'; -- fictício, B2B Qarvon, arquivado ou moeda ≠ BRL
  end;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

create table public.growth_public_config (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  enabled boolean not null default false,
  niches jsonb not null default '[]'::jsonb,
  texts jsonb not null default '{}'::jsonb,
  forward_mode text not null default 'ON_CONTACT' check (forward_mode in ('NEVER','ON_CONTACT','ON_THRESHOLD')),
  forward_min_investment numeric(14,2) check (forward_min_investment is null or forward_min_investment >= 0),
  capture_enabled boolean not null default true,
  scheduling_enabled boolean not null default true,
  notice_version text not null default '1' check (length(notice_version) between 1 and 40),
  notice_text text not null default '' check (length(notice_text) <= 1500),
  promotional_option boolean not null default false,
  variation_pct numeric(4,2) not null default 0.20 check (variation_pct between 0 and 0.5),
  updated_at timestamptz not null default now(),
  constraint growth_public_threshold check (forward_mode <> 'ON_THRESHOLD' or forward_min_investment is not null)
);
create unique index growth_public_config_one_enabled on public.growth_public_config ((true)) where enabled;

create table public.calc_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  niche text, company text, mode text,
  inputs jsonb, scenarios jsonb, results jsonb, benchmark_snapshot jsonb, engine_version text,
  attribution jsonb not null default '{}'::jsonb,
  step_reached integer not null default 0,
  contact_name text, contact_whatsapp text, whatsapp_normalized text, contact_email text,
  consent_notice_version text, consent_promotional boolean,
  lead_id uuid, crm_status text not null default 'NONE',
  report_token_hash text unique, report_expires_at timestamptz, report_requested_at timestamptz,
  schedule_clicked_at timestamptz,
  started_at timestamptz not null default now(), last_activity_at timestamptz not null default now(), completed_at timestamptz,
  constraint calc_sessions_id_org unique (id, organization_id),
  foreign key (lead_id, organization_id) references public.leads (id, organization_id)
);
create index calc_sessions_org_started on public.calc_sessions (organization_id, started_at desc);
create index calc_sessions_lead on public.calc_sessions (lead_id) where lead_id is not null;
create table public.calc_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  session_id uuid not null references public.calc_sessions(id) on delete cascade,
  event_type text not null check (event_type in ('SESSION_STARTED','STEP_COMPLETED','SIMULATION_COMPLETED','CONTACT_CAPTURED','REPORT_REQUESTED','REPORT_DOWNLOADED','SCHEDULE_CLICKED')),
  meta jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index calc_events_session on public.calc_events (session_id, created_at);

alter table public.growth_public_config enable row level security;
alter table public.calc_sessions enable row level security;
alter table public.calc_events enable row level security;
revoke all on public.growth_public_config, public.calc_sessions, public.calc_events from anon, authenticated;
grant select on public.growth_public_config, public.calc_sessions, public.calc_events to authenticated;
create policy growth_public_config_admin on public.growth_public_config for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy calc_sessions_crm on public.calc_sessions for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy calc_events_crm on public.calc_events for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));

create or replace function public._calc_org() returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare v uuid[];
begin
  select array_agg(organization_id) into v from public.growth_public_config where enabled;
  if v is null or array_length(v, 1) <> 1 then raise exception 'QARVON_NOT_FOUND'; end if;
  return v[1];
end $$;
revoke execute on function public._calc_org() from public, anon, authenticated;

create or replace function public._calc_session(p_hash text, p_lock boolean default false) returns public.calc_sessions
language plpgsql security definer set search_path = ''
as $$
declare v public.calc_sessions; v_org uuid := public._calc_org();
begin
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_lock then select * into v from public.calc_sessions where token_hash = p_hash and organization_id = v_org for update;
  else select * into v from public.calc_sessions where token_hash = p_hash and organization_id = v_org; end if;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  return v;
end $$;
revoke execute on function public._calc_session(text, boolean) from public, anon, authenticated;

-- configuração pública + referências APROVADAS (aggregadas, sem fonte interna)
create or replace function public.calc_get_public_config() returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._calc_org(); c public.growth_public_config;
begin
  select * into c from public.growth_public_config where organization_id = v_org;
  return jsonb_build_object('niches', c.niches, 'texts', c.texts, 'capture_enabled', c.capture_enabled, 'scheduling_enabled', c.scheduling_enabled,
    'notice_version', c.notice_version, 'notice_text', c.notice_text, 'promotional_option', c.promotional_option, 'variation_pct', c.variation_pct,
    'benchmarks', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'niche', b.niche, 'sub_niche', b.sub_niche, 'metric', b.metric, 'value', b.value,
        'confidence', b.confidence, 'sample_size', b.sample_size, 'origin_class', b.origin_class, 'metric_definition', b.metric_definition,
        'period_start', b.period_start, 'period_end', b.period_end, 'reference_date', b.reference_date, 'currency', b.currency, 'source_kind', b.source_kind,
        'source', case when b.origin_class in ('OS_CLIENT_DEMAND') then 'Dados operacionais agregados da Qarvon' else b.source end,
        'platform', b.platform, 'region', b.region, 'objective', b.objective, 'lead_definition', b.lead_definition, 'is_demo', false,
        'archived_at', null, 'import_ref', null) order by b.niche, b.metric)
      from public.growth_benchmarks b where b.organization_id = v_org and b.public_approved and b.archived_at is null and not b.is_demo
        and b.origin_class <> 'OS_B2B_ACQUISITION' and b.currency = 'BRL'), '[]'::jsonb));
end $$;

create or replace function public.calc_start_session(p_hash text, p_attribution jsonb) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._calc_org(); v_id uuid; v_attr jsonb := '{}'::jsonb; k text;
begin
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'QARVON_INVALID_INPUT'; end if;
  foreach k in array array['utm_source','utm_medium','utm_campaign','utm_content','utm_term','campaign_id','adset_id','ad_id','fbclid','referrer_host'] loop
    if p_attribution ? k and nullif(left(p_attribution->>k, 200), '') is not null then v_attr := v_attr || jsonb_build_object(k, left(p_attribution->>k, 200)); end if;
  end loop;
  insert into public.calc_sessions (organization_id, token_hash, attribution) values (v_org, p_hash, v_attr) returning id into v_id;
  insert into public.calc_events (organization_id, session_id, event_type) values (v_org, v_id, 'SESSION_STARTED');
  return v_id;
end $$;

create or replace function public.calc_record_event(p_hash text, p_type text, p_meta jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare v public.calc_sessions := public._calc_session(p_hash, true);
begin
  if p_type not in ('STEP_COMPLETED','SCHEDULE_CLICKED') then raise exception 'QARVON_INVALID_INPUT'; end if;
  if length(coalesce(p_meta, '{}')::text) > 500 then raise exception 'QARVON_INVALID_INPUT'; end if;
  insert into public.calc_events (organization_id, session_id, event_type, meta) values (v.organization_id, v.id, p_type, coalesce(p_meta, '{}'));
  update public.calc_sessions set last_activity_at = now(),
    step_reached = case when p_type = 'STEP_COMPLETED' then greatest(step_reached, coalesce((p_meta->>'step')::int, 0)) else step_reached end,
    schedule_clicked_at = case when p_type = 'SCHEDULE_CLICKED' then coalesce(schedule_clicked_at, now()) else schedule_clicked_at end
  where id = v.id;
end $$;

create or replace function public.calc_save_simulation(p_hash text, p_niche text, p_company text, p_mode text, p_inputs jsonb, p_scenarios jsonb, p_results jsonb, p_snapshot jsonb, p_engine text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.calc_sessions := public._calc_session(p_hash, true);
begin
  if p_mode not in ('INVESTMENT','TARGET') or length(p_inputs::text) > 20000 or length(p_scenarios::text) > 40000 or length(p_results::text) > 80000 then raise exception 'QARVON_INVALID_INPUT'; end if;
  update public.calc_sessions set niche = left(p_niche, 120), company = nullif(left(trim(p_company), 160), ''), mode = p_mode, inputs = p_inputs, scenarios = p_scenarios, results = p_results,
    benchmark_snapshot = p_snapshot, engine_version = p_engine, step_reached = greatest(step_reached, 5), completed_at = coalesce(completed_at, now()), last_activity_at = now() where id = v.id;
  insert into public.calc_events (organization_id, session_id, event_type) values (v.organization_id, v.id, 'SIMULATION_COMPLETED');
end $$;

-- Contato opcional. Não é qualificação. Encaminhamento ao CRM por critério configurável; nunca move etapa de lead existente.
create or replace function public.calc_capture_contact(p_hash text, p_contact jsonb, p_consent jsonb, p_report_hash text, p_report_expires timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v public.calc_sessions := public._calc_session(p_hash, true); c public.growth_public_config; v_wa text; v_norm text; v_status text := 'NOT_FORWARDED';
  v_existing uuid; v_source uuid; v_lead public.leads; v_invest numeric; v_forward boolean; v_lead_id uuid := v.lead_id;
begin
  select * into c from public.growth_public_config where organization_id = v.organization_id;
  if not c.capture_enabled or v.results is null then raise exception 'QARVON_INVALID_INPUT'; end if;
  if c.notice_text <> '' and coalesce(p_consent->>'notice_version', '') <> c.notice_version then raise exception 'QARVON_INVALID_INPUT'; end if;
  if p_report_hash !~ '^[0-9a-f]{64}$' then raise exception 'QARVON_INVALID_INPUT'; end if;
  v_wa := nullif(left(p_contact->>'whatsapp', 30), '');
  if length(coalesce(trim(p_contact->>'name'), '')) < 2 or (v_wa is null and nullif(p_contact->>'email', '') is null) then raise exception 'QARVON_INVALID_INPUT'; end if;
  v_norm := case when v_wa is null then null else public._normalize_whatsapp_br(v_wa) end;

  update public.calc_sessions set contact_name = left(trim(p_contact->>'name'), 120), contact_whatsapp = v_wa, whatsapp_normalized = v_norm,
    contact_email = nullif(left(p_contact->>'email', 200), ''), company = coalesce(nullif(left(trim(p_contact->>'company'), 160), ''), company),
    consent_notice_version = p_consent->>'notice_version', consent_promotional = c.promotional_option and coalesce((p_consent->>'promotional')::boolean, false),
    report_token_hash = p_report_hash, report_expires_at = p_report_expires, report_requested_at = now(), last_activity_at = now() where id = v.id;

  v_invest := coalesce((v.inputs->>'mediaInvestment')::numeric, (v.results->'BASE'->>'mediaInvestment')::numeric);
  v_forward := case c.forward_mode when 'ON_CONTACT' then true when 'ON_THRESHOLD' then coalesce(v_invest >= c.forward_min_investment, false) else false end;
  if v.lead_id is not null then v_status := v.crm_status;
  elsif not v_forward then v_status := 'NOT_FORWARDED';
  elsif v_norm is null then v_status := case when v_wa is null then 'SKIPPED_NO_PHONE' else 'SKIPPED_UNSUPPORTED_PHONE' end;
  else
    perform pg_advisory_xact_lock(public._lead_whatsapp_lock_key(v.organization_id, v_norm));
    select l.id into v_existing from public.leads l join public.pipeline_stages ps on ps.id = l.stage_id
      where l.organization_id = v.organization_id and l.whatsapp_normalized = v_norm and ps.stage_type = 'OPEN' order by l.created_at desc limit 1 for update of l;
    if found then
      update public.leads set last_intake_at = now() where id = v_existing; -- não altera etapa nem qualificação
      v_lead_id := v_existing; v_status := 'LINKED_EXISTING';
    else
      insert into public.lead_sources (organization_id, name, active) values (v.organization_id, 'Calculadora Qarvon', true) on conflict (organization_id, name) do nothing;
      select id into v_source from public.lead_sources where organization_id = v.organization_id and name = 'Calculadora Qarvon';
      v_lead := public._create_lead_with_pipeline_core(v.organization_id, v_source, null, null, jsonb_strip_nulls(jsonb_build_object(
        'name', left(trim(p_contact->>'name'), 120), 'whatsapp', v_wa, 'campaign', v.attribution->>'utm_campaign')));
      v_lead_id := v_lead.id; v_status := 'LINKED_NEW';
    end if;
  end if;
  update public.calc_sessions set lead_id = v_lead_id, crm_status = v_status where id = v.id;
  insert into public.calc_events (organization_id, session_id, event_type, meta) values (v.organization_id, v.id, 'CONTACT_CAPTURED', jsonb_build_object('crm_status', v_status)),
    (v.organization_id, v.id, 'REPORT_REQUESTED', '{}');
  return jsonb_build_object('crm_status', v_status, 'lead_linked', v_lead_id is not null, 'schedulable', v_lead_id is not null and c.scheduling_enabled);
end $$;

-- dados do relatório por token (expira; resposta idêntica para inválido/expirado)
create or replace function public.calc_get_report_data(p_report_hash text) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v public.calc_sessions; v_org uuid := public._calc_org(); c public.growth_public_config;
begin
  if p_report_hash !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into v from public.calc_sessions where report_token_hash = p_report_hash and organization_id = v_org and report_expires_at > now() and results is not null;
  if not found then return null; end if;
  select * into c from public.growth_public_config where organization_id = v_org;
  insert into public.calc_events (organization_id, session_id, event_type) values (v.organization_id, v.id, 'REPORT_DOWNLOADED');
  return jsonb_build_object('company', v.company, 'created_at', v.completed_at, 'engine_version', v.engine_version, 'scenarios', v.scenarios, 'results', v.results,
    'benchmark_snapshot', coalesce(v.benchmark_snapshot, '[]'::jsonb), 'next_steps', c.texts->>'nextSteps');
end $$;

create or replace function public.calc_get_booking_target(p_hash text) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v public.calc_sessions := public._calc_session(p_hash); c public.growth_public_config;
begin
  select * into c from public.growth_public_config where organization_id = v.organization_id;
  return jsonb_build_object('lead_id', v.lead_id, 'enabled', c.scheduling_enabled);
end $$;

create or replace function public.save_growth_public_config(p jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid; n jsonb; t jsonb := coalesce(p->'texts', '{}'); k text;
begin
  if jsonb_typeof(coalesce(p->'niches', '[]')) <> 'array' or jsonb_array_length(coalesce(p->'niches', '[]')) > 30 then raise exception 'QARVON_INVALID_INPUT'; end if;
  for n in select * from jsonb_array_elements(coalesce(p->'niches', '[]')) loop
    if coalesce(n->>'key', '') !~ '^[a-z0-9][a-z0-9-]{0,40}$' or length(coalesce(n->>'label', '')) not between 1 and 80 then raise exception 'QARVON_INVALID_INPUT'; end if;
  end loop;
  for k in select jsonb_object_keys(t) loop
    if k not in ('title','subtitle','nextSteps','closing') or length(t->>k) > 500 then raise exception 'QARVON_INVALID_INPUT'; end if;
  end loop;
  if coalesce((p->>'enabled')::boolean, false) and jsonb_array_length(coalesce(p->'niches', '[]')) = 0 then raise exception 'QARVON_INVALID_INPUT'; end if;
  begin
    insert into public.growth_public_config (organization_id, enabled, niches, texts, forward_mode, forward_min_investment, capture_enabled, scheduling_enabled, notice_version, notice_text, promotional_option, variation_pct)
    values (v_org, coalesce((p->>'enabled')::boolean, false), coalesce(p->'niches', '[]'), t, coalesce(p->>'forward_mode', 'ON_CONTACT'), nullif(p->>'forward_min_investment', '')::numeric,
      coalesce((p->>'capture_enabled')::boolean, true), coalesce((p->>'scheduling_enabled')::boolean, true), coalesce(nullif(p->>'notice_version', ''), '1'), coalesce(p->>'notice_text', ''),
      coalesce((p->>'promotional_option')::boolean, false), coalesce((p->>'variation_pct')::numeric, 0.2))
    on conflict (organization_id) do update set enabled = excluded.enabled, niches = excluded.niches, texts = excluded.texts, forward_mode = excluded.forward_mode,
      forward_min_investment = excluded.forward_min_investment, capture_enabled = excluded.capture_enabled, scheduling_enabled = excluded.scheduling_enabled,
      notice_version = excluded.notice_version, notice_text = excluded.notice_text, promotional_option = excluded.promotional_option, variation_pct = excluded.variation_pct, updated_at = now();
  exception when check_violation or unique_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'QARVON_INVALID_INPUT';
  end;
end $$;

-- Analytics da calculadora como origem separada (sessões ≠ contatos ≠ oportunidades). Sem métricas financeiras.
create or replace function public.calc_analytics(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid; r jsonb;
begin
  with s as (select * from public.calc_sessions where organization_id = v_org and started_at >= p_from and started_at < (p_to + 1)),
  gl as (select distinct id sid, lead_id, started_at since, coalesce(attribution->>'utm_source', '(direto)') src from s where lead_id is not null),
  meet as (select gl.sid from gl where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.status = 'CONFIRMED' and a.created_at >= gl.since)),
  won as (select gl.sid, count(distinct d.id) n from gl join public.deals d on d.organization_id = v_org and d.lead_id = gl.lead_id and d.closed_at >= gl.since group by gl.sid)
  select jsonb_build_object(
    'sessions', (select count(*) from s),
    'simulations_started', (select count(*) from s where step_reached >= 1 or results is not null),
    'steps', (select coalesce(jsonb_object_agg(step, n), '{}') from (select st step, count(*) n from s, generate_series(1, 8) st where s.step_reached >= st group by st) x),
    'simulations_completed', (select count(*) from s where results is not null),
    'contacts_identified', (select count(*) from s where contact_name is not null),
    'reports_requested', (select count(*) from s where report_requested_at is not null),
    'schedule_clicks', (select count(*) from s where schedule_clicked_at is not null),
    'leads_linked', (select count(*) from s where lead_id is not null),
    'meetings_confirmed', (select count(*) from meet),
    'contracts_won', (select coalesce(sum(n), 0) from won),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('source', src, 'sessions', ss, 'completed', cm, 'contacts', ct, 'meetings', mt, 'won', wn) order by ss desc), '[]') from (
      select coalesce(s.attribution->>'utm_source', '(direto)') src, count(*) ss, count(*) filter (where s.results is not null) cm, count(*) filter (where s.contact_name is not null) ct,
        count(*) filter (where s.id in (select sid from meet)) mt, coalesce(sum((select n from won w where w.sid = s.id)), 0) wn from s group by 1) y)
  ) into r;
  return r;
end $$;

do $$ begin
  revoke execute on function public.calc_get_public_config(), public.calc_start_session(text, jsonb), public.calc_record_event(text, text, jsonb),
    public.calc_save_simulation(text, text, text, text, jsonb, jsonb, jsonb, jsonb, text), public.calc_capture_contact(text, jsonb, jsonb, text, timestamptz),
    public.calc_get_report_data(text), public.calc_get_booking_target(text), public.save_growth_public_config(jsonb), public.calc_analytics(date, date),
    public.set_growth_benchmark_public(uuid, boolean), public.archive_growth_benchmark(uuid, boolean) from public, anon, authenticated;
  grant execute on function public.calc_get_public_config(), public.calc_start_session(text, jsonb), public.calc_record_event(text, text, jsonb),
    public.calc_save_simulation(text, text, text, text, jsonb, jsonb, jsonb, jsonb, text), public.calc_capture_contact(text, jsonb, jsonb, text, timestamptz),
    public.calc_get_report_data(text), public.calc_get_booking_target(text) to service_role;
  grant execute on function public.save_growth_public_config(jsonb), public.calc_analytics(date, date), public.set_growth_benchmark_public(uuid, boolean), public.archive_growth_benchmark(uuid, boolean) to authenticated;
end $$;
