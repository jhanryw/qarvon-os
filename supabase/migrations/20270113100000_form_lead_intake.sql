-- Captação de leads separada da qualificação (nova migration; não altera migrations aplicadas).
-- Antes: só sessão QUALIFICADA gerava lead. Agora: toda submissão concluída com WhatsApp válido gera ou
-- vincula lead (dedupe por WhatsApp em etapa OPEN, inalterado), com e-mail (resposta 'email') e observação de
-- qualificação. Formulário com config.crm.enabled = false não alimenta o CRM.
-- Pré-validação: select prosrc ~ 'v_status = ''qualified'' and v_s.lead_id' from pg_proc where proname='ingest_form_event';
-- Pós-validação: select prosrc ~ 'crm' from pg_proc where proname='ingest_form_event'; -- true
-- Recuperação: reaplicar as definições de 20261223100000_form_manager.sql. Depois: notify pgrst, 'reload schema';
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
    'email', nullif(left(v_s.answers->>'email', 200), ''),
    'note', 'Formulário "' || v_f.name || '" — ' || case v_s.qualification_status when 'qualified' then 'qualificado' when 'disqualified' then 'NÃO qualificado' || coalesce(' (' || v_s.disqualification_reason || ')', '') else 'em andamento' end,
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
    -- Captação ≠ qualificação: toda submissão CONCLUÍDA (qualificada ou não) com contato válido gera/vincula lead,
    -- salvo formulário com crm.enabled = false. A qualificação fica na sessão e na observação do lead.
    if v_status in ('qualified','disqualified') and v_s.lead_id is null
       and coalesce((v_ver.config->'crm'->>'enabled')::boolean, true) then
      perform public._link_form_session_to_lead(v_s.id, null);
      select * into v_s from public.form_sessions where id = v_s.id;
    end if;
  end if;
  return jsonb_build_object('duplicate', false, 'applied', v_apply, 'new_session', v_new, 'session_id', v_s.id,
    'lead_id', v_s.lead_id, 'crm_status', v_s.crm_status);
end $$;

notify pgrst, 'reload schema';
