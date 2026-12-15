-- B2: formulários públicos versionados, sessões, eventos e ligação ao CRM.
-- Escrita só por RPCs SECURITY DEFINER (service_role). Visitantes anônimos não
-- têm acesso a nada; a organização é sempre derivada do formulário publicado.
create table public.public_forms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,60}$'),
  config_key text not null,                       -- id estável da configuração (FormConfig.id)
  name text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','PUBLISHED','ARCHIVED')),
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint public_forms_slug_key unique (slug), -- o domínio público resolve só pelo slug
  constraint public_forms_id_org_key unique (id, organization_id),
  constraint public_forms_published_requires_version check (status <> 'PUBLISHED' or published_version_id is not null)
);
create unique index public_forms_org_key_idx on public.public_forms (organization_id, config_key);

create table public.public_form_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  form_id uuid not null,
  version_number int not null check (version_number > 0),
  label text not null,                            -- FormConfig.version, enviado nos eventos
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  content_hash text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','PUBLISHED','SUPERSEDED')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint public_form_versions_number_key unique (form_id, version_number),
  constraint public_form_versions_id_org_key unique (id, organization_id),
  foreign key (form_id, organization_id) references public.public_forms (id, organization_id)
);
create index public_form_versions_form_label_idx on public.public_form_versions (form_id, label);
alter table public.public_forms add constraint public_forms_published_version_fk
  foreign key (published_version_id, organization_id) references public.public_form_versions (id, organization_id);

-- Versão publicada é imutável (respostas históricas continuam interpretáveis).
create function public.guard_form_version_immutable() returns trigger language plpgsql as $$
begin
  if old.status <> 'DRAFT' and (new.config is distinct from old.config or new.content_hash <> old.content_hash
      or new.label <> old.label or new.version_number <> old.version_number) then
    raise exception 'QARVON_VERSION_IMMUTABLE';
  end if;
  if old.status <> 'DRAFT' and new.status = 'DRAFT' then raise exception 'QARVON_VERSION_IMMUTABLE'; end if;
  return new;
end $$;
create trigger guard_form_version_immutable before update on public.public_form_versions
  for each row execute function public.guard_form_version_immutable();

create table public.form_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  form_id uuid not null,
  form_version_id uuid not null,                  -- fixada na primeira interação
  session_key text not null check (length(session_key) between 1 and 100),
  qualification_status text not null default 'pending' check (qualification_status in ('pending','qualified','disqualified')),
  disqualification_reason text,
  contactable boolean not null default false,
  current_step_index int not null default 0,
  last_completed_step_id text,
  answers jsonb not null default '{}',            -- respostas validadas no servidor
  contact_name text,
  contact_whatsapp text,                          -- E.164 recomputado no servidor
  whatsapp_normalized text,                       -- mesma normalização do CRM (leads.whatsapp_normalized)
  attribution_first jsonb,
  attribution_last jsonb,
  started_at timestamptz not null,
  last_activity_at timestamptz not null default now(),
  last_client_updated_at timestamptz,
  completed_at timestamptz,
  calendar_redirect_at timestamptz,               -- clique no botão; NÃO é reunião marcada
  lead_id uuid,
  crm_status text not null default 'NONE' check (crm_status in ('NONE','LINKED_NEW','LINKED_EXISTING','SKIPPED_NO_PHONE','SKIPPED_UNSUPPORTED_PHONE')),
  created_at timestamptz not null default now(),
  constraint form_sessions_key unique (form_id, session_key),
  constraint form_sessions_id_org_key unique (id, organization_id),
  foreign key (form_id, organization_id) references public.public_forms (id, organization_id),
  foreign key (form_version_id, organization_id) references public.public_form_versions (id, organization_id),
  foreign key (lead_id, organization_id) references public.leads (id, organization_id)
);
create index form_sessions_lead_idx on public.form_sessions (organization_id, lead_id);
create index form_sessions_whatsapp_idx on public.form_sessions (organization_id, whatsapp_normalized) where whatsapp_normalized is not null;
create index form_sessions_form_started_idx on public.form_sessions (form_id, started_at desc);

create table public.form_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  session_id uuid not null,
  event_id text not null,
  content_hash text not null,                      -- reenvio idêntico = mesmo hash; resposta corrigida = hash novo
  event_type text not null check (event_type in ('form_progress','form_qualified','form_disqualified','calendar_redirect')),
  qualification_status text not null,
  client_qualification_status text,                -- o que o navegador declarou (não é autoridade)
  status_mismatch boolean not null default false,
  disqualification_reason text,
  step_index int,
  applied boolean not null default false,          -- false = chegou fora de ordem; só registrado
  client_updated_at timestamptz,
  received_at timestamptz not null default now(),
  constraint form_events_dedupe unique (session_id, event_id, content_hash),
  foreign key (session_id, organization_id) references public.form_sessions (id, organization_id)
);
create index form_events_session_idx on public.form_events (organization_id, session_id, received_at);

create table public.form_ingest_failures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  form_slug text,
  reason text not null,                            -- código, sem dados pessoais
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['public_forms','public_form_versions','form_sessions','form_events','form_ingest_failures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- configuração: só ADMIN; sessões/eventos: quem opera o CRM (ADMIN, SALES)
create policy public_forms_admin_read on public.public_forms for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy public_form_versions_admin_read on public.public_form_versions for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
create policy form_sessions_crm_read on public.form_sessions for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy form_events_crm_read on public.form_events for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));
create policy form_ingest_failures_admin_read on public.form_ingest_failures for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');
-- nomes dos formulários são úteis ao CRM (detalhe do lead): visão sem configuração
create view public.form_catalog with (security_invoker = false) as
  select f.id, f.organization_id, f.slug, f.name, v.id as version_id, v.label as version_label, v.version_number
  from public.public_forms f join public.public_form_versions v on v.form_id = f.id
  where f.organization_id = public.current_profile_organization_id()
    and public.current_profile_role() in ('ADMIN','SALES');
revoke all on public.form_catalog from anon, authenticated;
grant select on public.form_catalog to authenticated;

-- Importação idempotente. Nunca altera um formulário existente com conteúdo
-- diferente (edições futuras do builder não são sobrescritas).
create or replace function public.import_public_form(p_organization_id uuid, p_config jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_slug text := p_config->>'slug'; v_key text := p_config->>'id';
  v_hash text := encode(sha256(convert_to(p_config::text, 'UTF8')), 'hex');
  v_form public.public_forms; v_version uuid; v_has_versions boolean;
begin
  if not exists (select 1 from public.organizations where id = p_organization_id)
     or v_slug is null or v_key is null or jsonb_typeof(p_config->'questions') <> 'array' then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  select * into v_form from public.public_forms where slug = v_slug;
  if found then
    if v_form.organization_id <> p_organization_id then raise exception 'QARVON_SLUG_TAKEN'; end if;
    if exists (select 1 from public.public_form_versions where form_id = v_form.id and content_hash = v_hash) then
      return jsonb_build_object('form_id', v_form.id, 'result', 'UNCHANGED');
    end if;
    select exists (select 1 from public.public_form_versions where form_id = v_form.id) into v_has_versions;
    if v_has_versions then
      return jsonb_build_object('form_id', v_form.id, 'result', 'SKIPPED_EXISTS_DIFFERENT');
    end if;
  else
    insert into public.public_forms (organization_id, slug, config_key, name)
      values (p_organization_id, v_slug, v_key, coalesce(p_config->>'niche', v_slug)) returning * into v_form;
  end if;
  insert into public.public_form_versions (organization_id, form_id, version_number, label, config, content_hash, status, published_at)
    values (p_organization_id, v_form.id, 1, coalesce(p_config->>'version', '1'), p_config, v_hash, 'PUBLISHED', now())
    returning id into v_version;
  update public.public_forms set status = 'PUBLISHED', published_version_id = v_version, updated_at = now() where id = v_form.id;
  return jsonb_build_object('form_id', v_form.id, 'version_id', v_version, 'result', 'IMPORTED');
end $$;

-- Publicado e visível ao público (servidor).
create or replace function public.get_published_form(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('form_id', f.id, 'version_id', v.id, 'label', v.label, 'config', v.config)
  from public.public_forms f join public.public_form_versions v on v.id = f.published_version_id and v.organization_id = f.organization_id
  where f.slug = p_slug and f.status = 'PUBLISHED' and v.status = 'PUBLISHED'
$$;

-- Versão que governa um evento: a da sessão (se existir) ou a rotulada pelo cliente
-- entre as não-rascunho; nunca rascunho.
create or replace function public.resolve_form_version(p_slug text, p_session_key text, p_label text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_form public.public_forms; v_ver public.public_form_versions; v_pinned uuid;
begin
  select * into v_form from public.public_forms where slug = p_slug and status = 'PUBLISHED';
  if not found then return null; end if;
  select form_version_id into v_pinned from public.form_sessions where form_id = v_form.id and session_key = p_session_key;
  if v_pinned is not null then
    select * into v_ver from public.public_form_versions where id = v_pinned;
  else
    select * into v_ver from public.public_form_versions
      where form_id = v_form.id and label = p_label and status in ('PUBLISHED','SUPERSEDED')
      order by version_number desc limit 1;
  end if;
  if v_ver.id is null then return null; end if;
  return jsonb_build_object('form_id', v_form.id, 'version_id', v_ver.id, 'label', v_ver.label, 'config', v_ver.config);
end $$;

create or replace function public.record_form_ingest_failure(p_slug text, p_reason text)
returns void language sql security definer set search_path = ''
as $$
  insert into public.form_ingest_failures (organization_id, form_slug, reason)
  select (select organization_id from public.public_forms where slug = p_slug), left(p_slug, 61), left(p_reason, 60)
$$;

-- Ingestão de um evento já validado pelo servidor. Organização, formulário e
-- versão vêm da versão informada pelo servidor; nada vem do navegador.
create or replace function public.ingest_form_event(p_version_id uuid, p_session_key text, p_event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_ver public.public_form_versions; v_form public.public_forms; v_s public.form_sessions;
  v_new boolean := false; v_inserted uuid; v_apply boolean; v_cu timestamptz := (p_event->>'client_updated_at')::timestamptz;
  v_status text := p_event->>'qualification_status'; v_wa text; v_source uuid; v_existing uuid; v_lead public.leads;
  v_answers jsonb := p_event->'answers'; v_attr jsonb := p_event->'attribution';
begin
  select * into v_ver from public.public_form_versions where id = p_version_id and status in ('PUBLISHED','SUPERSEDED');
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  select * into v_form from public.public_forms where id = v_ver.form_id and status = 'PUBLISHED';
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_session_key is null or length(p_session_key) not between 1 and 100 or v_status not in ('pending','qualified','disqualified') then
    raise exception 'QARVON_INVALID_INPUT';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_form.organization_id::text || ':' || p_session_key, 0));

  select * into v_s from public.form_sessions where form_id = v_form.id and session_key = p_session_key for update;
  if not found then
    insert into public.form_sessions (organization_id, form_id, form_version_id, session_key, started_at)
      values (v_form.organization_id, v_form.id, v_ver.id, p_session_key, coalesce((p_event->>'started_at')::timestamptz, now()))
      returning * into v_s;
    v_new := true;
  elsif v_s.form_version_id <> v_ver.id then
    raise exception 'QARVON_VERSION_MISMATCH'; -- sessão iniciada mantém a versão original
  end if;

  insert into public.form_events (organization_id, session_id, event_id, content_hash, event_type, qualification_status,
      client_qualification_status, status_mismatch, disqualification_reason, step_index, client_updated_at)
    values (v_s.organization_id, v_s.id, p_event->>'event_id', p_event->>'content_hash', p_event->>'event_type', v_status,
      p_event->>'client_qualification_status', coalesce((p_event->>'status_mismatch')::boolean, false),
      p_event->>'disqualification_reason', (p_event->>'step_index')::int, v_cu)
    on conflict (session_id, event_id, content_hash) do nothing
    returning id into v_inserted;
  if v_inserted is null then
    return jsonb_build_object('duplicate', true, 'applied', false, 'session_id', v_s.id, 'lead_id', v_s.lead_id, 'crm_status', v_s.crm_status);
  end if;

  v_apply := v_s.last_client_updated_at is null or v_cu is null or v_cu >= v_s.last_client_updated_at;
  if v_apply then
    v_wa := v_answers->>'whatsapp_e164';
    update public.form_sessions set
      qualification_status = v_status,
      disqualification_reason = case when v_status = 'disqualified' then p_event->>'disqualification_reason' end,
      contactable = v_wa is not null,
      current_step_index = coalesce((p_event->>'step_index')::int, current_step_index),
      last_completed_step_id = p_event->>'last_completed_step_id',
      answers = v_answers,
      contact_name = v_answers->>'name',
      contact_whatsapp = v_wa,
      whatsapp_normalized = public._normalize_whatsapp_br(v_wa),
      attribution_first = coalesce(attribution_first, v_attr),
      attribution_last = case when v_attr is not null and v_attr <> '{}' then v_attr else attribution_last end,
      last_activity_at = now(),
      last_client_updated_at = coalesce(v_cu, last_client_updated_at),
      completed_at = case when v_status in ('qualified','disqualified') then coalesce(completed_at, now()) else null end,
      calendar_redirect_at = case when p_event->>'event_type' = 'calendar_redirect' then coalesce(calendar_redirect_at, now()) else calendar_redirect_at end
    where id = v_s.id returning * into v_s;
    update public.form_events set applied = true where id = v_inserted;

    -- Oportunidade: só sessão QUALIFICADA e identificada; uma por sessão.
    if v_status = 'qualified' and v_s.lead_id is null then
      if v_wa is null then
        update public.form_sessions set crm_status = 'SKIPPED_NO_PHONE' where id = v_s.id;
      elsif v_s.whatsapp_normalized is null then
        update public.form_sessions set crm_status = 'SKIPPED_UNSUPPORTED_PHONE' where id = v_s.id; -- CRM só normaliza números BR
      else
        perform pg_advisory_xact_lock(public._lead_whatsapp_lock_key(v_s.organization_id, v_s.whatsapp_normalized));
        select l.id into v_existing from public.leads l join public.pipeline_stages ps on ps.id = l.stage_id
          where l.organization_id = v_s.organization_id and l.whatsapp_normalized = v_s.whatsapp_normalized and ps.stage_type = 'OPEN'
          order by l.created_at desc limit 1 for update of l;
        if found then
          update public.leads set last_intake_at = now() where id = v_existing; -- nunca move estágio
          update public.form_sessions set lead_id = v_existing, crm_status = 'LINKED_EXISTING' where id = v_s.id;
        else
          insert into public.lead_sources (organization_id, name, active) values (v_s.organization_id, 'Formulário Qarvon', true)
            on conflict (organization_id, name) do nothing;
          select id into v_source from public.lead_sources where organization_id = v_s.organization_id and name = 'Formulário Qarvon';
          v_lead := public._create_lead_with_pipeline_core(v_s.organization_id, v_source, null, null, jsonb_strip_nulls(jsonb_build_object(
            'name', v_s.contact_name, 'whatsapp', v_s.contact_whatsapp, 'instagram', v_answers->>'instagram_username',
            'campaign', v_attr->>'utm_campaign')));
          update public.form_sessions set lead_id = v_lead.id, crm_status = 'LINKED_NEW' where id = v_s.id;
        end if;
      end if;
      select * into v_s from public.form_sessions where id = v_s.id;
    end if;
  end if;
  return jsonb_build_object('duplicate', false, 'applied', v_apply, 'new_session', v_new, 'session_id', v_s.id,
    'lead_id', v_s.lead_id, 'crm_status', v_s.crm_status);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'import_public_form(uuid, jsonb)','get_published_form(text)','resolve_form_version(text, text, text)',
    'record_form_ingest_failure(text, text)','ingest_form_event(uuid, text, jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
