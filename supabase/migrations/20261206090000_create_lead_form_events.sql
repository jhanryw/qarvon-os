-- Fase 4, item 1/3: captura de formulários em progresso e desqualificados
-- SEM criar um lead completo no CRM (privacidade — só um visitante que
-- concluiu e qualificou vira lead; docs/specs/05-crm.md). Tabela própria,
-- não lead_submissions: lead_submissions.lead_id é NOT NULL (exige um lead
-- já existente), e estes eventos deliberadamente não têm lead associado.
--
-- Mesma credencial/token da LP pública (integration_credentials) — não é
-- "um segundo endpoint", é um evento adicional no mesmo contrato de
-- integração (ver app/api/integrations/leads/route.ts e
-- docs/N8N_WEBHOOK_SPEC.md do repo do formulário para os nomes de evento).
create table public.lead_form_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  integration_credential_id uuid not null,

  external_session_id text not null,
  event_id text not null,
  event_type text not null,
  question_id text,
  disqualification_reason text,
  contactable boolean not null default false,
  raw_payload jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),

  constraint lead_form_events_event_type_check
    check (event_type in ('PROGRESS', 'DISQUALIFIED', 'CALENDAR_REDIRECT')),

  -- Idempotência por evento, mesmo padrão de lead_submissions
  -- (external_submission_id): reenviar o mesmo event_id nunca duplica.
  constraint lead_form_events_org_event_id_key unique (organization_id, event_id),

  constraint lead_form_events_credential_same_organization
    foreign key (integration_credential_id, organization_id)
    references public.integration_credentials (id, organization_id)
);

create index lead_form_events_org_session_idx
  on public.lead_form_events (organization_id, external_session_id);

alter table public.lead_form_events enable row level security;

create policy lead_form_events_select_own_org
  on public.lead_form_events
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- Sem policy de INSERT: escrita só via record_lead_form_event (SECURITY
-- DEFINER, grant só para service_role) — mesmo padrão de deals/
-- create_lead_from_integration.
