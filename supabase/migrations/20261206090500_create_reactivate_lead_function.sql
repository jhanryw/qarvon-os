-- Fase 4, item 11: possibilidade de reativação de um lead perdido (LOST).
-- Move para um estágio OPEN e limpa o motivo/observação de perda — o
-- histórico da perda em si continua intacto em lead_stage_history
-- (CLAUDE.md §6), só o estado atual do lead muda.
create or replace function public.reactivate_lead(
  p_lead_id uuid,
  p_target_stage_id uuid
) returns public.leads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_current_stage public.pipeline_stages;
  v_target_stage public.pipeline_stages;
  v_lead public.leads;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not v_profile_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select ps.* into v_current_stage
    from public.leads l
    join public.pipeline_stages ps on ps.id = l.stage_id
    where l.id = p_lead_id and l.organization_id = v_organization_id;
  if not found then
    perform public.raise_qarvon_error('QARVON_LEAD_NOT_FOUND');
  end if;
  if v_current_stage.stage_type <> 'LOST' then
    perform public.raise_qarvon_error('QARVON_LEAD_NOT_LOST');
  end if;

  select * into v_target_stage
    from public.pipeline_stages
    where id = p_target_stage_id and organization_id = v_organization_id;
  if not found then
    perform public.raise_qarvon_error('QARVON_STAGE_NOT_FOUND');
  end if;
  if v_target_stage.stage_type <> 'OPEN' then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  v_lead := public._move_lead_to_stage_core(
    v_organization_id, p_lead_id, p_target_stage_id, v_profile_id
  );

  update public.leads
    set lost_reason_id = null,
        lost_note = null
    where id = p_lead_id
    returning * into v_lead;

  return v_lead;
end;
$$;

revoke execute on function public.reactivate_lead(uuid, uuid) from public;
revoke execute on function public.reactivate_lead(uuid, uuid) from anon;
revoke execute on function public.reactivate_lead(uuid, uuid) from service_role;
grant execute on function public.reactivate_lead(uuid, uuid) to authenticated;
