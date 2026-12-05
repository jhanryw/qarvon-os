-- move_production_task_to_stage: mesmo racional de move_lead_to_stage
-- (lock + valida destino na mesma organização + grava histórico), sem o
-- conceito de pipeline (só uma lista de etapas por organização) e sem
-- fechamento WON/LOST (não existe no fluxo de produção).
--
-- Recorrência (docs/specs/04-production.md §4): ao entrar na etapa de
-- maior "position" ativa (a última do fluxo, ex. "Publicado"), se a
-- tarefa tiver recurrence_type <> 'NONE', uma nova ocorrência é criada
-- automaticamente na primeira etapa, com capture_date/production_deadline/
-- publish_date deslocadas pelo intervalo da recorrência (quando
-- preenchidas) — decisão registrada em docs/DECISIONS.md (não há
-- especificação mais detalhada no spec sobre o gatilho exato).
create or replace function public._production_task_next_date(
  p_date date,
  p_recurrence public.production_task_recurrence
) returns date
language sql
immutable
as $$
  select case p_recurrence
    when 'WEEKLY' then p_date + interval '7 days'
    when 'BIWEEKLY' then p_date + interval '14 days'
    when 'MONTHLY' then p_date + interval '1 month'
    else null
  end::date
$$;

create or replace function public._move_production_task_to_stage_core(
  p_organization_id uuid,
  p_task_id uuid,
  p_target_stage_id uuid,
  p_changed_by uuid
) returns public.production_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.production_tasks;
  v_from_stage_id uuid;
  v_target_stage public.production_stages;
  v_first_stage_id uuid;
  v_max_position integer;
begin
  select * into v_task
    from public.production_tasks
    where id = p_task_id and organization_id = p_organization_id
    for update;

  if not found then
    perform public.raise_qarvon_error('QARVON_PRODUCTION_TASK_NOT_FOUND');
  end if;

  select * into v_target_stage
    from public.production_stages
    where id = p_target_stage_id and organization_id = p_organization_id
    for share;

  if not found then
    perform public.raise_qarvon_error('QARVON_STAGE_NOT_FOUND');
  end if;

  if v_task.stage_id = p_target_stage_id then
    return v_task;
  end if;

  if not v_target_stage.active then
    perform public.raise_qarvon_error('QARVON_STAGE_INACTIVE');
  end if;

  v_from_stage_id := v_task.stage_id;

  update public.production_tasks
    set stage_id = v_target_stage.id
    where id = p_task_id
    returning * into v_task;

  insert into public.production_task_stage_history (
    organization_id, task_id, from_stage_id, to_stage_id, changed_by
  ) values (
    p_organization_id, p_task_id, v_from_stage_id, v_target_stage.id, p_changed_by
  );

  select max(position) into v_max_position
    from public.production_stages
    where organization_id = p_organization_id and active;

  if v_target_stage.position = v_max_position and v_task.recurrence_type <> 'NONE' then
    select id into v_first_stage_id
      from public.production_stages
      where organization_id = p_organization_id and active
      order by position asc
      limit 1;

    if v_first_stage_id is not null then
      insert into public.production_tasks (
        organization_id, client_id, stage_id, responsible_profile_id,
        title, description, script, content_type, priority,
        production_deadline, capture_date, publish_date,
        drive_links, recurrence_type, recurrence_source_task_id
      ) values (
        p_organization_id, v_task.client_id, v_first_stage_id, v_task.responsible_profile_id,
        v_task.title, v_task.description, v_task.script, v_task.content_type, v_task.priority,
        public._production_task_next_date(v_task.production_deadline, v_task.recurrence_type),
        public._production_task_next_date(v_task.capture_date, v_task.recurrence_type),
        public._production_task_next_date(v_task.publish_date, v_task.recurrence_type),
        v_task.drive_links, v_task.recurrence_type,
        coalesce(v_task.recurrence_source_task_id, v_task.id)
      );
    end if;
  end if;

  return v_task;
end;
$$;

revoke execute on function public._move_production_task_to_stage_core(uuid, uuid, uuid, uuid) from public;
revoke execute on function public._move_production_task_to_stage_core(uuid, uuid, uuid, uuid) from anon;
revoke execute on function public._move_production_task_to_stage_core(uuid, uuid, uuid, uuid) from authenticated;
revoke execute on function public._move_production_task_to_stage_core(uuid, uuid, uuid, uuid) from service_role;

create or replace function public.move_production_task_to_stage(
  p_task_id uuid,
  p_target_stage_id uuid
) returns public.production_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
begin
  v_profile_id := auth.uid();

  select organization_id, active
    into v_organization_id, v_profile_active
    from public.profiles
    where id = v_profile_id;

  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  return public._move_production_task_to_stage_core(
    v_organization_id, p_task_id, p_target_stage_id, v_profile_id
  );
end;
$$;

revoke execute on function public.move_production_task_to_stage(uuid, uuid) from public;
revoke execute on function public.move_production_task_to_stage(uuid, uuid) from anon;
revoke execute on function public.move_production_task_to_stage(uuid, uuid) from service_role;
grant execute on function public.move_production_task_to_stage(uuid, uuid) to authenticated;
