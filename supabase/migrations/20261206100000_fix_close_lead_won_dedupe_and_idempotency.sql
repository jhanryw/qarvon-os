-- Correção de dois problemas reais na primeira versão de close_lead_won
-- com conversão em cliente (20261206090400), apontados antes da validação
-- ao vivo:
--
-- 1) Dedupe automático por NOME comercial é perigoso — duas empresas
--    diferentes podem ter nomes iguais/parecidos (ex.: duas "Studio
--    Beleza" em cidades diferentes). Unificação automática só é segura
--    por um identificador forte (WhatsApp). Sem isso, a função nunca mais
--    decide por nome — cria cliente novo, e cabe à UI (ver
--    lib/clients/queries.ts findClientNameMatches) oferecer candidatos por
--    nome como SUGESTÃO, nunca aplicados sem confirmação explícita do
--    usuário (p_client_id).
-- 2) client_services era inserido a cada chamada de close_lead_won,
--    mesmo em correções (reenviar com mrr/tcv diferente no mesmo lead já
--    WON) — duplicava os serviços contratados. Agora só insere serviços
--    na primeira vez que o deal é criado para este lead.
--
-- Mesma assinatura da versão anterior — create or replace substitui no
-- lugar, sem necessidade de drop (CLAUDE.md §4: nova migration, não edita
-- a 20261206090400 já aplicada).
create or replace function public.close_lead_won(
  p_lead_id uuid,
  p_target_stage_id uuid,
  p_mrr numeric,
  p_tcv numeric,
  p_note text,
  p_client_id uuid default null,
  p_service_type_ids uuid[] default null
) returns table (
  lead_id uuid,
  deal_id uuid,
  client_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_target_stage public.pipeline_stages;
  v_lead public.leads;
  v_deal_id uuid;
  v_client_id uuid;
  v_whatsapp_match_count int;
  v_service_type_id uuid;
  v_deal_already_existed boolean;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not v_profile_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_mrr is null and p_tcv is null then
    perform public.raise_qarvon_error('QARVON_DEAL_VALUE_REQUIRED');
  end if;
  if (p_mrr is not null and p_mrr < 0) or (p_tcv is not null and p_tcv < 0) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_target_stage
    from public.pipeline_stages
    where id = p_target_stage_id and organization_id = v_organization_id;
  if not found then
    perform public.raise_qarvon_error('QARVON_STAGE_NOT_FOUND');
  end if;
  if v_target_stage.stage_type <> 'WON' then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  v_lead := public._move_lead_to_stage_core(
    v_organization_id, p_lead_id, p_target_stage_id, v_profile_id
  );

  select exists (
    select 1 from public.deals where lead_id = p_lead_id
  ) into v_deal_already_existed;

  if p_client_id is not null then
    if not exists (
      select 1 from public.clients
      where id = p_client_id and organization_id = v_organization_id
    ) then
      perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
    end if;
    v_client_id := p_client_id;
  elsif v_deal_already_existed then
    -- Correção de um fechamento já existente sem client_id novo: mantém o
    -- cliente já vinculado, nunca re-decide por heurística.
    select client_id into v_client_id from public.deals where lead_id = p_lead_id;
  else
    -- Dedupe automático SÓ por identificador forte (WhatsApp) — nunca por
    -- nome (nomes parecidos/iguais não implicam a mesma empresa). Mais de
    -- um cliente com o mesmo WhatsApp na organização é ambíguo: não há
    -- heurística segura, então a chamada falha e pede para o humano
    -- escolher explicitamente via p_client_id (ver
    -- QARVON_CLIENT_MATCH_AMBIGUOUS em lib/errors.ts).
    select count(*) into v_whatsapp_match_count
      from public.clients c
      where c.organization_id = v_organization_id
        and v_lead.whatsapp is not null
        and c.whatsapp = v_lead.whatsapp;

    if v_whatsapp_match_count > 1 then
      perform public.raise_qarvon_error('QARVON_CLIENT_MATCH_AMBIGUOUS');
    elsif v_whatsapp_match_count = 1 then
      select c.id into v_client_id
        from public.clients c
        where c.organization_id = v_organization_id
          and c.whatsapp = v_lead.whatsapp;
    else
      insert into public.clients (organization_id, trade_name, whatsapp, email, website, instagram)
      values (
        v_organization_id,
        coalesce(v_lead.company, v_lead.name),
        v_lead.whatsapp,
        v_lead.email,
        v_lead.website,
        v_lead.instagram
      )
      returning id into v_client_id;
    end if;
  end if;

  insert into public.deals (
    organization_id, lead_id, mrr, tcv, note, closed_by, client_id
  ) values (
    v_organization_id, p_lead_id, p_mrr, p_tcv, p_note, v_profile_id, v_client_id
  )
  on conflict on constraint deals_lead_id_key do update
    set mrr = excluded.mrr,
        tcv = excluded.tcv,
        note = excluded.note,
        client_id = excluded.client_id,
        updated_at = now()
  returning id into v_deal_id;

  insert into public.conversion_events (organization_id, deal_id, event_name)
  values (v_organization_id, v_deal_id, 'Purchase')
  on conflict on constraint conversion_events_deal_event_key do nothing;

  -- Serviços contratados só são criados na PRIMEIRA vez que este lead
  -- fecha (v_deal_already_existed = false) — reenviar o fechamento para
  -- corrigir mrr/tcv/note nunca duplica client_services. Ajustar serviços
  -- depois é sempre feito em /clientes/[id], nunca reenviando este RPC.
  if p_service_type_ids is not null and not v_deal_already_existed then
    foreach v_service_type_id in array p_service_type_ids loop
      if exists (
        select 1 from public.service_types
        where id = v_service_type_id and organization_id = v_organization_id
      ) then
        insert into public.client_services (
          organization_id, client_id, service_type_id, billing_type, amount
        ) values (
          v_organization_id,
          v_client_id,
          v_service_type_id,
          (case when p_mrr is not null then 'RECURRING' else 'ONE_TIME' end)::public.client_service_billing_type,
          coalesce(p_mrr, p_tcv, 0)
        );
      end if;
    end loop;
  end if;

  return query select v_lead.id, v_deal_id, v_client_id;
end;
$$;
