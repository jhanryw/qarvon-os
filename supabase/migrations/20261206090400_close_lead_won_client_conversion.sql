-- Fase 4, itens 8/9/10: conversão de lead ganho em cliente (sem duplicar
-- cadastro) + seleção dos serviços contratados no fechamento. Substitui
-- close_lead_won (create or replace — mesma assinatura antiga ainda
-- funciona, novos parâmetros são opcionais) em vez de editar a migration
-- já aplicada 20260907100300 (CLAUDE.md §4).
alter table public.deals
  add column client_id uuid;

alter table public.deals
  add constraint deals_client_same_organization
  foreign key (client_id, organization_id)
  references public.clients (id, organization_id);

-- drop explícito antes do create: a assinatura nova tem 2 parâmetros extras
-- (overload, não substituição automática) — sem o drop, as duas funções
-- coexistiriam e o PostgREST ficaria ambíguo sobre qual chamar.
drop function if exists public.close_lead_won(uuid, uuid, numeric, numeric, text);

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
  v_match_count int;
  v_service_type_id uuid;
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

  if p_client_id is not null then
    if not exists (
      select 1 from public.clients
      where id = p_client_id and organization_id = v_organization_id
    ) then
      perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
    end if;
    v_client_id := p_client_id;
  else
    -- Dedupe automático: um lead ganho só reaproveita um cliente existente
    -- quando o match é inequívoco (mesmo WhatsApp OU mesmo nome comercial,
    -- exatamente um resultado) — ambíguo ou nenhum vira cliente novo, nunca
    -- escolhido às cegas. UI pode sempre informar p_client_id explicitamente
    -- para evitar esta heurística.
    select count(*) into v_match_count
      from public.clients c
      where c.organization_id = v_organization_id
        and (
          (v_lead.whatsapp is not null and c.whatsapp = v_lead.whatsapp)
          or lower(c.trade_name) = lower(v_lead.name)
        );

    if v_match_count = 1 then
      select c.id into v_client_id
        from public.clients c
        where c.organization_id = v_organization_id
          and (
            (v_lead.whatsapp is not null and c.whatsapp = v_lead.whatsapp)
            or lower(c.trade_name) = lower(v_lead.name)
          );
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

  -- Item 9/10: serviços contratados no fechamento configuram a área
  -- operacional do cliente (client_services já é o que o módulo de
  -- Produção e o financeiro consultam — nenhuma tabela nova necessária).
  -- amount simplificado a partir do próprio deal: TCV implica cobrança
  -- única, MRR implica recorrente; UI pode sempre ajustar depois em
  -- /clientes/[id].
  if p_service_type_ids is not null then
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
          case when p_mrr is not null then 'RECURRING' else 'ONE_TIME' end,
          coalesce(p_mrr, p_tcv, 0)
        );
      end if;
    end loop;
  end if;

  return query select v_lead.id, v_deal_id, v_client_id;
end;
$$;

revoke execute on function public.close_lead_won(uuid, uuid, numeric, numeric, text, uuid, uuid[]) from public;
revoke execute on function public.close_lead_won(uuid, uuid, numeric, numeric, text, uuid, uuid[]) from anon;
revoke execute on function public.close_lead_won(uuid, uuid, numeric, numeric, text, uuid, uuid[]) from service_role;
grant execute on function public.close_lead_won(uuid, uuid, numeric, numeric, text, uuid, uuid[]) to authenticated;
