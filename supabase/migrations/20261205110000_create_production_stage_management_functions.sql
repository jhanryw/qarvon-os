-- Gestão de etapas do Kanban de produção pelo usuário (Configurações >
-- Produção) — mesmo racional de create/update/reorder/delete_pipeline_stage
-- (20260907100100), simplificado: sem conceito de stage_type (OPEN/WON/
-- LOST) nem de pipeline, só uma lista ordenada por organização. Nenhuma
-- etapa é estruturalmente protegida (não há "Lead Novo"/"Ganho"/"Perdido"
-- aqui) — qualquer etapa pode ser renomeada/desativada/reordenada/excluída.

create or replace function public.create_production_stage(
  p_name text
) returns public.production_stages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_next_position integer;
  v_stage public.production_stages;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_name is null or length(trim(p_name)) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  perform 1 from public.production_stages
    where organization_id = v_organization_id
    for update;

  select coalesce(max(position), 0) + 1 into v_next_position
    from public.production_stages
    where organization_id = v_organization_id;

  insert into public.production_stages (organization_id, name, position, active)
  values (v_organization_id, p_name, v_next_position, true)
  returning * into v_stage;

  return v_stage;
end;
$$;

revoke execute on function public.create_production_stage(text) from public;
revoke execute on function public.create_production_stage(text) from anon;
revoke execute on function public.create_production_stage(text) from service_role;
grant execute on function public.create_production_stage(text) to authenticated;

create or replace function public.update_production_stage(
  p_stage_id uuid,
  p_name text,
  p_active boolean
) returns public.production_stages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_stage public.production_stages;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if not exists (
    select 1 from public.production_stages
    where id = p_stage_id and organization_id = v_organization_id
    for update
  ) then
    perform public.raise_qarvon_error('QARVON_STAGE_NOT_FOUND');
  end if;

  if p_name is not null and length(trim(p_name)) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  -- Nunca deixa a organização sem nenhuma etapa ativa (o board depende de
  -- pelo menos uma para criar tarefas).
  if p_active is false and not exists (
    select 1 from public.production_stages
    where organization_id = v_organization_id and active and id <> p_stage_id
  ) then
    perform public.raise_qarvon_error('QARVON_STAGE_PROTECTED');
  end if;

  update public.production_stages
    set name = coalesce(p_name, name),
        active = coalesce(p_active, active)
    where id = p_stage_id
    returning * into v_stage;

  return v_stage;
end;
$$;

revoke execute on function public.update_production_stage(uuid, text, boolean) from public;
revoke execute on function public.update_production_stage(uuid, text, boolean) from anon;
revoke execute on function public.update_production_stage(uuid, text, boolean) from service_role;
grant execute on function public.update_production_stage(uuid, text, boolean) to authenticated;

-- Reordena TODAS as etapas ativas da organização — o conjunto recebido
-- precisa bater exatamente com elas (mesma validação de
-- reorder_pipeline_stages, sem a exclusão de "Lead Novo").
create or replace function public.reorder_production_stages(
  p_stage_ids uuid[]
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_expected_count integer;
  v_given_count integer;
  v_distinct_count integer;
  v_positions integer[];
  v_index integer;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_stage_ids is null or array_length(p_stage_ids, 1) is null then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  perform 1 from public.production_stages
    where organization_id = v_organization_id
    for update;

  select count(*) into v_expected_count
    from public.production_stages
    where organization_id = v_organization_id and active;

  v_given_count := array_length(p_stage_ids, 1);
  select count(distinct x) into v_distinct_count from unnest(p_stage_ids) as x;

  if v_given_count <> v_expected_count or v_distinct_count <> v_given_count then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  if exists (
    select 1 from unnest(p_stage_ids) as given_id
    where not exists (
      select 1 from public.production_stages ps
      where ps.id = given_id and ps.organization_id = v_organization_id and ps.active
    )
  ) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select array_agg(position order by position) into v_positions
    from public.production_stages
    where organization_id = v_organization_id and active;

  for v_index in 1 .. v_given_count loop
    update public.production_stages
      set position = v_positions[v_index]
      where id = p_stage_ids[v_index];
  end loop;
end;
$$;

revoke execute on function public.reorder_production_stages(uuid[]) from public;
revoke execute on function public.reorder_production_stages(uuid[]) from anon;
revoke execute on function public.reorder_production_stages(uuid[]) from service_role;
grant execute on function public.reorder_production_stages(uuid[]) to authenticated;

-- delete_production_stage: se houver tarefas na etapa, exige
-- p_reassign_to_stage_id e migra em bloco (um evento de histórico por
-- tarefa migrada). Nunca apaga tarefa. Tenta excluir a etapa de verdade;
-- se já tiver histórico referenciando-a, cai para desativação.
create or replace function public.delete_production_stage(
  p_stage_id uuid,
  p_reassign_to_stage_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_stage public.production_stages;
  v_target public.production_stages;
  v_task_count integer;
begin
  v_profile_id := auth.uid();

  select organization_id, active into v_organization_id, v_profile_active
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select * into v_stage
    from public.production_stages
    where id = p_stage_id and organization_id = v_organization_id
    for update;
  if not found then
    perform public.raise_qarvon_error('QARVON_STAGE_NOT_FOUND');
  end if;

  if not exists (
    select 1 from public.production_stages
    where organization_id = v_organization_id and active and id <> p_stage_id
  ) then
    perform public.raise_qarvon_error('QARVON_STAGE_PROTECTED');
  end if;

  select count(*) into v_task_count from public.production_tasks where stage_id = p_stage_id;

  if v_task_count > 0 then
    if p_reassign_to_stage_id is null then
      perform public.raise_qarvon_error('QARVON_REASSIGN_STAGE_REQUIRED');
    end if;

    select * into v_target
      from public.production_stages
      where id = p_reassign_to_stage_id and organization_id = v_organization_id
      for share;
    if not found or v_target.id = p_stage_id then
      perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
    end if;

    insert into public.production_task_stage_history (
      organization_id, task_id, from_stage_id, to_stage_id, changed_by
    )
    select v_organization_id, t.id, v_stage.id, v_target.id, v_profile_id
    from public.production_tasks t
    where t.stage_id = p_stage_id;

    update public.production_tasks
      set stage_id = p_reassign_to_stage_id
      where stage_id = p_stage_id;
  end if;

  begin
    delete from public.production_stages where id = p_stage_id;
  exception
    when foreign_key_violation then
      update public.production_stages set active = false where id = p_stage_id;
  end;
end;
$$;

revoke execute on function public.delete_production_stage(uuid, uuid) from public;
revoke execute on function public.delete_production_stage(uuid, uuid) from anon;
revoke execute on function public.delete_production_stage(uuid, uuid) from service_role;
grant execute on function public.delete_production_stage(uuid, uuid) to authenticated;
