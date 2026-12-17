-- Gravação = compromisso da Agenda (appointments) vinculado a uma tarefa de produção.
-- Uma única fonte de verdade: o compromisso (data, hora, local, responsável, participantes).
-- production_tasks.capture_date continua existindo e é mantida em sincronia pelo app.
-- Tabela de vínculo (não altera RPCs/tabelas existentes). Participantes NÃO precisam de e-mail
-- (appointment_attendees referencia perfis internos).
-- Pré-validação: select to_regclass('public.production_task_recordings');  -- deve ser nulo
-- Recuperação: supabase/maintenance/rollback_20270104100000.sql
do $$ begin
  if to_regclass('public.production_task_recordings') is not null then
    raise exception 'production_task_recordings já existe; verifique antes de continuar.';
  end if;
end $$;

create table public.production_task_recordings (
  appointment_id uuid primary key,
  production_task_id uuid not null,
  organization_id uuid not null references public.organizations (id),
  created_at timestamptz not null default now(),
  constraint ptr_appointment_same_org foreign key (appointment_id, organization_id)
    references public.appointments (id, organization_id) on delete cascade,
  constraint ptr_task_same_org foreign key (production_task_id, organization_id)
    references public.production_tasks (id, organization_id)
);
create index ptr_task_idx on public.production_task_recordings (production_task_id);

alter table public.production_task_recordings enable row level security;
revoke all on public.production_task_recordings from anon, authenticated;
grant select, insert, delete on public.production_task_recordings to authenticated;
grant all on public.production_task_recordings to service_role;
create policy ptr_select_own_org on public.production_task_recordings for select to authenticated
  using (organization_id = public.current_profile_organization_id());
create policy ptr_insert_own_org on public.production_task_recordings for insert to authenticated
  with check (organization_id = public.current_profile_organization_id());
create policy ptr_delete_own_org on public.production_task_recordings for delete to authenticated
  using (organization_id = public.current_profile_organization_id());
-- Pós-validação: select relrowsecurity from pg_class where relname='production_task_recordings';
