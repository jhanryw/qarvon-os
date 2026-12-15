-- B3: gerenciador de formulários (rascunho, publicação, versões, duplicação,
-- arquivamento) e encaminhamento manual de contatos ao CRM.
-- Escrita só por RPCs SECURITY DEFINER; organização sempre derivada do perfil.
alter table public.public_forms
  add column default_lead_source_id uuid,
  add constraint public_forms_source_same_org foreign key (default_lead_source_id, organization_id)
    references public.lead_sources (id, organization_id);
alter table public.form_sessions
  add column forwarded_by uuid, add column forwarded_at timestamptz;
-- no máximo um rascunho por formulário
create unique index public_form_versions_one_draft on public.public_form_versions (form_id) where status = 'DRAFT';

create or replace function public._form_admin() returns uuid language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'QARVON_FORBIDDEN'; end if;
  return public.current_profile_organization_id();
end $$;

create or replace function public._form_hash(p jsonb) returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p::text, 'UTF8')), 'hex') $$;

-- Núcleo único (automático e manual): liga a sessão a um lead OPEN do mesmo
-- telefone ou cria um novo; nunca move etapa de lead existente.
create or replace function public._link_form_session_to_lead(p_session_id uuid, p_actor uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.form_sessions; v_existing uuid; v_source uuid; v_lead public.leads; v_f public.public_forms;
begin
  select * into v_s from public.form_sessions where id = p_session_id for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_s.lead_id is not null then return v_s.crm_status; end if;
  if v_s.contact_whatsapp is null then
    update public.form_sessions set crm_status = 'SKIPPED_NO_PHONE' where id = v_s.id; return 'SKIPPED_NO_PHONE';
  end if;
  if v_s.whatsapp_normalized is null then
    update public.form_sessions set crm_status = 'SKIPPED_UNSUPPORTED_PHONE' where id = v_s.id; return 'SKIPPED_UNSUPPORTED_PHONE';
  end if;
  perform pg_advisory_xact_lock(public._lead_whatsapp_lock_key(v_s.organization_id, v_s.whatsapp_normalized));
  select l.id into v_existing from public.leads l join public.pipeline_stages ps on ps.id = l.stage_id
    where l.organization_id = v_s.organization_id and l.whatsapp_normalized = v_s.whatsapp_normalized and ps.stage_type = 'OPEN'
    order by l.created_at desc limit 1 for update of l;
  if found then
    update public.leads set last_intake_at = now() where id = v_existing;
    update public.form_sessions set lead_id = v_existing, crm_status = 'LINKED_EXISTING', forwarded_by = p_actor, forwarded_at = case when p_actor is not null then now() end where id = v_s.id;
    return 'LINKED_EXISTING';
  end if;
  select * into v_f from public.public_forms where id = v_s.form_id;
  v_source := v_f.default_lead_source_id;
  if v_source is null then
    insert into public.lead_sources (organization_id, name, active) values (v_s.organization_id, 'Formulário Qarvon', true)
      on conflict (organization_id, name) do nothing;
    select id into v_source from public.lead_sources where organization_id = v_s.organization_id and name = 'Formulário Qarvon';
  end if;
  v_lead := public._create_lead_with_pipeline_core(v_s.organization_id, v_source, null, null, jsonb_strip_nulls(jsonb_build_object(
    'name', v_s.contact_name, 'whatsapp', v_s.contact_whatsapp, 'instagram', v_s.answers->>'instagram_username',
    'campaign', v_s.attribution_last->>'utm_campaign')));
  update public.form_sessions set lead_id = v_lead.id, crm_status = 'LINKED_NEW', forwarded_by = p_actor, forwarded_at = case when p_actor is not null then now() end where id = v_s.id;
  return 'LINKED_NEW';
end $$;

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

    -- Oportunidade automática: só sessão QUALIFICADA e identificada; uma por sessão.
    if v_status = 'qualified' and v_s.lead_id is null then
      perform public._link_form_session_to_lead(v_s.id, null);
      select * into v_s from public.form_sessions where id = v_s.id;
    end if;
  end if;
  return jsonb_build_object('duplicate', false, 'applied', v_apply, 'new_session', v_new, 'session_id', v_s.id,
    'lead_id', v_s.lead_id, 'crm_status', v_s.crm_status);
end $$;
-- Encaminhamento manual (ADMIN/SALES) de contato identificado, qualquer status.
create or replace function public.forward_session_to_crm(p_session_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public.current_profile_organization_id(); v_s public.form_sessions;
begin
  if public.current_profile_role() not in ('ADMIN','SALES') then raise exception 'QARVON_FORBIDDEN'; end if;
  select * into v_s from public.form_sessions where id = p_session_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_s.lead_id is not null then raise exception 'QARVON_ALREADY_LINKED'; end if;
  if v_s.contact_whatsapp is null then raise exception 'QARVON_NOT_IDENTIFIED'; end if;
  return public._link_form_session_to_lead(v_s.id, auth.uid());
end $$;

create or replace function public.create_public_form(p_slug text, p_name text, p_config jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_id uuid; v_cfg jsonb;
begin
  if p_slug !~ '^[a-z0-9][a-z0-9-]{0,60}$' or length(trim(coalesce(p_name,''))) = 0
     or jsonb_typeof(p_config->'questions') <> 'array' then raise exception 'QARVON_INVALID_INPUT'; end if;
  if exists (select 1 from public.public_forms where slug = p_slug) then raise exception 'QARVON_SLUG_TAKEN'; end if;
  v_cfg := jsonb_set(jsonb_set(p_config, '{slug}', to_jsonb(p_slug)), '{id}', to_jsonb(p_slug));
  insert into public.public_forms (organization_id, slug, config_key, name) values (v_org, p_slug, p_slug, trim(p_name)) returning id into v_id;
  insert into public.public_form_versions (organization_id, form_id, version_number, label, config, content_hash, status)
    values (v_org, v_id, 1, 'draft', v_cfg, public._form_hash(v_cfg), 'DRAFT');
  return v_id;
end $$;

-- Salva o rascunho. Publicado nunca é tocado. Slug só muda antes da 1ª publicação.
create or replace function public.save_form_draft(p_form_id uuid, p_config jsonb, p_name text, p_slug text, p_default_source uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms; v_n int; v_cfg jsonb; v_hash text;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_f.status = 'ARCHIVED' then raise exception 'QARVON_ARCHIVED'; end if;
  if jsonb_typeof(p_config->'questions') <> 'array' or length(trim(coalesce(p_name,''))) = 0 then raise exception 'QARVON_INVALID_INPUT'; end if;
  if p_slug is distinct from v_f.slug then
    if p_slug !~ '^[a-z0-9][a-z0-9-]{0,60}$' then raise exception 'QARVON_INVALID_INPUT'; end if;
    if exists (select 1 from public.public_form_versions where form_id = v_f.id and status <> 'DRAFT') then raise exception 'QARVON_SLUG_LOCKED'; end if;
    if exists (select 1 from public.public_forms where slug = p_slug and id <> v_f.id) then raise exception 'QARVON_SLUG_TAKEN'; end if;
    update public.public_forms set slug = p_slug, config_key = p_slug where id = v_f.id;
  end if;
  if p_default_source is not null and not exists (select 1 from public.lead_sources where id = p_default_source and organization_id = v_org) then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  v_cfg := jsonb_set(jsonb_set(p_config, '{slug}', to_jsonb(p_slug)), '{id}', to_jsonb(p_slug));
  v_hash := public._form_hash(v_cfg);
  update public.public_forms set name = trim(p_name), default_lead_source_id = p_default_source, updated_at = now() where id = v_f.id;
  update public.public_form_versions set config = v_cfg, content_hash = v_hash where form_id = v_f.id and status = 'DRAFT';
  if not found then
    select coalesce(max(version_number), 0) + 1 into v_n from public.public_form_versions where form_id = v_f.id;
    insert into public.public_form_versions (organization_id, form_id, version_number, label, config, content_hash, status)
      values (v_org, v_f.id, v_n, 'draft', v_cfg, v_hash, 'DRAFT');
  end if;
  return v_hash;
end $$;

-- Publica o rascunho (hash esperado evita publicar algo diferente do validado).
create or replace function public.publish_form_draft(p_form_id uuid, p_expected_hash text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms; v_d public.public_form_versions; v_label text;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_f.status = 'ARCHIVED' then raise exception 'QARVON_ARCHIVED'; end if;
  select * into v_d from public.public_form_versions where form_id = v_f.id and status = 'DRAFT' for update;
  if not found then raise exception 'QARVON_NO_DRAFT'; end if;
  if v_d.content_hash is distinct from p_expected_hash then raise exception 'QARVON_DRAFT_CHANGED'; end if;
  v_label := 'v' || v_d.version_number;
  update public.public_form_versions set status = 'SUPERSEDED' where form_id = v_f.id and status = 'PUBLISHED';
  update public.public_form_versions set status = 'PUBLISHED', label = v_label,
    config = jsonb_set(config, '{version}', to_jsonb(v_label)), content_hash = public._form_hash(jsonb_set(config, '{version}', to_jsonb(v_label))),
    published_at = now() where id = v_d.id;
  update public.public_forms set status = 'PUBLISHED', published_version_id = v_d.id, updated_at = now() where id = v_f.id;
  return v_d.id;
end $$;

create or replace function public.set_form_state(p_form_id uuid, p_action text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_action = 'UNPUBLISH' and v_f.status = 'PUBLISHED' then
    update public.public_forms set status = 'DRAFT', updated_at = now() where id = v_f.id;
  elsif p_action = 'REPUBLISH' and v_f.status = 'DRAFT' and v_f.published_version_id is not null then
    update public.public_forms set status = 'PUBLISHED', updated_at = now() where id = v_f.id;
  elsif p_action = 'ARCHIVE' and v_f.status <> 'ARCHIVED' then
    update public.public_forms set status = 'ARCHIVED', updated_at = now() where id = v_f.id;
  elsif p_action = 'RESTORE' and v_f.status = 'ARCHIVED' then
    update public.public_forms set status = 'DRAFT', updated_at = now() where id = v_f.id; -- volta despublicado
  else raise exception 'QARVON_INVALID_INPUT'; end if;
  return (select status from public.public_forms where id = v_f.id);
end $$;

-- Rollback explícito: copia uma versão anterior para o rascunho (depois se publica).
create or replace function public.restore_form_version(p_form_id uuid, p_version_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms; v_v public.public_form_versions; v_n int; v_hash text;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org for update;
  if not found or v_f.status = 'ARCHIVED' then raise exception 'QARVON_NOT_FOUND'; end if;
  select * into v_v from public.public_form_versions where id = p_version_id and form_id = v_f.id and status <> 'DRAFT';
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  v_hash := public._form_hash(v_v.config);
  update public.public_form_versions set config = v_v.config, content_hash = v_hash where form_id = v_f.id and status = 'DRAFT';
  if not found then
    select coalesce(max(version_number), 0) + 1 into v_n from public.public_form_versions where form_id = v_f.id;
    insert into public.public_form_versions (organization_id, form_id, version_number, label, config, content_hash, status)
      values (v_org, v_f.id, v_n, 'draft', v_v.config, v_hash, 'DRAFT');
  end if;
  return v_hash;
end $$;

-- Nova identidade e slug; copia só a configuração (nunca sessões/respostas/eventos).
create or replace function public.duplicate_public_form(p_form_id uuid, p_slug text, p_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms; v_cfg jsonb;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  select config into v_cfg from public.public_form_versions where form_id = v_f.id
    order by (status = 'DRAFT') desc, version_number desc limit 1;
  return public.create_public_form(p_slug, p_name, v_cfg);
end $$;

-- Leitura do rascunho/versão para o editor e o preview (ADMIN da própria org).
create or replace function public.get_form_for_edit(p_form_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_f public.public_forms; v_d public.public_form_versions;
begin
  select * into v_f from public.public_forms where id = p_form_id and organization_id = v_org;
  if not found then return null; end if;
  select * into v_d from public.public_form_versions where form_id = v_f.id
    order by (status = 'DRAFT') desc, version_number desc limit 1;
  return jsonb_build_object('id', v_f.id, 'slug', v_f.slug, 'name', v_f.name, 'status', v_f.status,
    'default_lead_source_id', v_f.default_lead_source_id, 'has_draft', v_d.status = 'DRAFT',
    'config', v_d.config, 'content_hash', v_d.content_hash);
end $$;

do $$
declare f text;
begin
  foreach f in array array['forward_session_to_crm(uuid)','create_public_form(text, text, jsonb)',
    'save_form_draft(uuid, jsonb, text, text, uuid)','publish_form_draft(uuid, text)','set_form_state(uuid, text)',
    'restore_form_version(uuid, uuid)','duplicate_public_form(uuid, text, text)','get_form_for_edit(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_form_admin()','_form_hash(jsonb)','_link_form_session_to_lead(uuid, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
-- ingest_form_event mantém grants do B2 (create or replace preserva), reafirmados:
revoke execute on function public.ingest_form_event(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_form_event(uuid, text, jsonb) to service_role;

-- SALES consulta nomes dos formulários na central de respostas (sem configuração).
create policy public_forms_crm_read on public.public_forms for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'SALES');
