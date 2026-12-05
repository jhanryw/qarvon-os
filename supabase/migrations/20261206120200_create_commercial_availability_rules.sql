-- Regras de disponibilidade da agenda pública comercial
-- (docs/specs/06-scheduling.md). Uma linha por organização: a agenda
-- pública usa SÓ a disponibilidade do responsável comercial configurado
-- aqui, nunca a agenda de qualquer integrante que esteja logado — captações
-- e compromissos da equipe não disputam esta disponibilidade (mesmo
-- requisito do spec).
--
-- weekly_hours: jsonb por dia da semana (chaves "0".."6", domingo=0, igual
-- JS Date.getDay(), para o front não precisar converter), cada valor uma
-- lista de intervalos ["09:00","12:00"] em horário local da organização
-- (timezone abaixo) — permite múltiplos blocos por dia (manhã/tarde) sem
-- modelar isso como linhas separadas, suficiente para a escala atual.
create table public.commercial_availability_rules (
  organization_id uuid primary key references public.organizations (id),
  responsible_profile_id uuid not null,

  timezone text not null default 'America/Sao_Paulo',
  weekly_hours jsonb not null default '{}'::jsonb,
  meeting_duration_minutes integer not null default 30,
  buffer_minutes integer not null default 0,
  min_notice_hours integer not null default 12,
  max_days_ahead integer not null default 30,

  -- Nome do evento criado no Google Calendar/Meet — configurável
  -- (docs/specs/06-scheduling.md: "nunca fixo em 'Reunião Estratégica'").
  event_title_template text not null default 'Reunião com {{lead_name}}',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint commercial_availability_rules_duration_positive
    check (meeting_duration_minutes > 0),
  constraint commercial_availability_rules_buffer_non_negative
    check (buffer_minutes >= 0),
  constraint commercial_availability_rules_notice_non_negative
    check (min_notice_hours >= 0),
  constraint commercial_availability_rules_days_ahead_positive
    check (max_days_ahead > 0),

  constraint commercial_availability_rules_responsible_same_organization
    foreign key (responsible_profile_id, organization_id)
    references public.profiles (id, organization_id)
);

create trigger commercial_availability_rules_set_updated_at
  before update on public.commercial_availability_rules
  for each row
  execute function public.set_updated_at();

alter table public.commercial_availability_rules enable row level security;

create policy commercial_availability_rules_select_own_org
  on public.commercial_availability_rules
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- Escrita restrita a ADMIN — a página pública de agendamento é a parte
-- sensível do negócio (todo lead qualificado passa por aqui), então quem
-- configura disponibilidade/duração/antecedência é administração, não
-- qualquer vendedor. Validação do role dentro da RPC
-- (upsert_commercial_availability_rules), não aqui: RLS não tem acesso
-- direto a profiles.role sem outra consulta, e centralizar a regra na RPC
-- evita duplicar a checagem em duas camadas.
create policy commercial_availability_rules_no_direct_write
  on public.commercial_availability_rules
  for all
  to authenticated
  using (false)
  with check (false);
