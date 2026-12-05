-- Mesmo padrão de create_lead_from_integration: organization_id resolvido
-- SÓ a partir da credencial, nunca aceito como parâmetro. SECURITY DEFINER,
-- execute só para service_role — chamada pelo mesmo backend que já validou
-- o token Bearer da credencial antes de chegar aqui.
create or replace function public.record_lead_form_event(
  p_integration_credential_id uuid,
  p_event_id text,
  p_event_type text,
  p_external_session_id text,
  p_question_id text,
  p_disqualification_reason text,
  p_contactable boolean,
  p_raw_payload jsonb
) returns public.lead_form_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_credential public.integration_credentials;
  v_row public.lead_form_events;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_external_session_id is null or length(trim(p_external_session_id)) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;
  if p_event_type not in ('PROGRESS', 'DISQUALIFIED', 'CALENDAR_REDIRECT') then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_credential
    from public.integration_credentials
    where id = p_integration_credential_id;

  if not found or not v_credential.active then
    perform public.raise_qarvon_error('QARVON_INVALID_CREDENTIAL');
  end if;

  -- Idempotente: reenvio do mesmo event_id retorna a linha já gravada em
  -- vez de violar o unique ou duplicar o evento.
  select * into v_row
    from public.lead_form_events
    where organization_id = v_credential.organization_id
      and event_id = p_event_id;

  if found then
    return v_row;
  end if;

  insert into public.lead_form_events (
    organization_id, integration_credential_id, external_session_id,
    event_id, event_type, question_id, disqualification_reason,
    contactable, raw_payload
  ) values (
    v_credential.organization_id, v_credential.id, p_external_session_id,
    p_event_id, p_event_type, p_question_id, p_disqualification_reason,
    coalesce(p_contactable, false), coalesce(p_raw_payload, '{}'::jsonb)
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.record_lead_form_event(uuid, text, text, text, text, text, boolean, jsonb) from public;
revoke execute on function public.record_lead_form_event(uuid, text, text, text, text, text, boolean, jsonb) from anon;
revoke execute on function public.record_lead_form_event(uuid, text, text, text, text, text, boolean, jsonb) from authenticated;
grant execute on function public.record_lead_form_event(uuid, text, text, text, text, text, boolean, jsonb) to service_role;
