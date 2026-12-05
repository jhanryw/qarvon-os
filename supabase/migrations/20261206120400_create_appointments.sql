-- Compromissos da agenda interna (docs/specs/06-scheduling.md). Não
-- duplica production_tasks (capture_date/production_deadline continuam
-- sendo a fonte de verdade de gravações/entregas) — a agenda consolidada
-- os LÊ separadamente e sobrepõe visualmente (lib/scheduling/queries.ts),
-- nunca copia essas datas para aqui. appointments é só para o que não tem
-- outro dono: reuniões (internas ou com cliente/lead), incluindo as
-- criadas pela agenda pública.
create type public.appointment_status as enum ('CONFIRMED', 'CANCELLED');

-- PUBLIC_BOOKING = criado pela página pública de agendamento (sempre tem
-- lead_id e booking_link_id); INTERNAL = criado por alguém da equipe pela
-- agenda interna (lead_id/booking_link_id sempre nulos).
create type public.appointment_source as enum ('INTERNAL', 'PUBLIC_BOOKING');

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),

  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  meet_link text,

  -- A quem pertence o evento no Google Calendar (de quem é o calendário
  -- onde o evento real foi criado) — nunca nulo quando google_event_id
  -- não é nulo. Para PUBLIC_BOOKING é sempre o responsável comercial
  -- (commercial_availability_rules.responsible_profile_id no momento da
  -- criação); para INTERNAL é quem criou o compromisso.
  owner_profile_id uuid,
  google_event_id text,

  client_id uuid,
  lead_id uuid,

  source public.appointment_source not null default 'INTERNAL',
  status public.appointment_status not null default 'CONFIRMED',
  cancelled_at timestamptz,
  cancellation_reason text,

  -- Preenchido quando este compromisso é o resultado de um reagendamento
  -- de outro (histórico auditável — nunca sobrescreve o registro anterior,
  -- mesmo princípio de "mudança de estágio gera histórico" do CRM, CLAUDE.md
  -- §6): o compromisso antigo fica CANCELLED com cancellation_reason
  -- 'RESCHEDULED', e este novo aponta para ele.
  rescheduled_from_appointment_id uuid,

  created_by_profile_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint appointments_title_not_blank check (length(trim(title)) > 0),
  constraint appointments_ends_after_starts check (ends_at > starts_at),
  constraint appointments_cancelled_consistency check (
    (status = 'CANCELLED' and cancelled_at is not null)
    or (status = 'CONFIRMED' and cancelled_at is null)
  ),
  constraint appointments_public_booking_has_lead check (
    (source = 'PUBLIC_BOOKING' and lead_id is not null)
    or (source = 'INTERNAL')
  ),

  constraint appointments_owner_same_organization
    foreign key (owner_profile_id, organization_id)
    references public.profiles (id, organization_id),
  constraint appointments_created_by_same_organization
    foreign key (created_by_profile_id, organization_id)
    references public.profiles (id, organization_id),
  constraint appointments_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id),
  constraint appointments_lead_same_organization
    foreign key (lead_id, organization_id)
    references public.leads (id, organization_id),
  constraint appointments_rescheduled_from_fkey
    foreign key (rescheduled_from_appointment_id)
    references public.appointments (id)
);

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row
  execute function public.set_updated_at();

-- Visão consolidada da organização por período (agenda mensal/semanal).
create index appointments_organization_id_starts_at_idx
  on public.appointments (organization_id, starts_at);

-- Checagem de conflito/disponibilidade por responsável (agenda pública e
-- individual) — exclui CANCELLED para não bloquear horário já liberado.
create index appointments_owner_profile_id_starts_at_idx
  on public.appointments (owner_profile_id, starts_at)
  where status = 'CONFIRMED';

create index appointments_lead_id_idx on public.appointments (lead_id) where lead_id is not null;
create index appointments_client_id_idx on public.appointments (client_id) where client_id is not null;

alter table public.appointments enable row level security;

create policy appointments_select_own_org
  on public.appointments
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy appointments_insert_own_org
  on public.appointments
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy appointments_update_own_org
  on public.appointments
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

-- Sem policy de DELETE: cancelamento é status, não exclusão (histórico
-- auditável, mesmo princípio de leads/deals).

-- Alvo da FK composta de appointment_attendees abaixo — precisa existir
-- ANTES da tabela que referencia (id, organization_id) como unique key
-- composta, senão o create table seguinte falha com 42830 ("there is no
-- unique constraint matching given keys").
alter table public.appointments
  add constraint appointments_id_organization_id_key unique (id, organization_id);

-- Participantes (N:N) — "filtros por integrante" e múltiplos convidados
-- internos num mesmo compromisso.
create table public.appointment_attendees (
  appointment_id uuid not null,
  profile_id uuid not null,
  organization_id uuid not null,

  primary key (appointment_id, profile_id),

  constraint appointment_attendees_appointment_same_organization
    foreign key (appointment_id, organization_id)
    references public.appointments (id, organization_id),
  constraint appointment_attendees_profile_same_organization
    foreign key (profile_id, organization_id)
    references public.profiles (id, organization_id)
);

create index appointment_attendees_profile_id_idx on public.appointment_attendees (profile_id);

alter table public.appointment_attendees enable row level security;

create policy appointment_attendees_select_own_org
  on public.appointment_attendees
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy appointment_attendees_insert_own_org
  on public.appointment_attendees
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy appointment_attendees_delete_own_org
  on public.appointment_attendees
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
