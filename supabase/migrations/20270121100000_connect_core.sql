-- Qarvon Connect: schema completo. Só cria objetos connect_*; não altera coluna, dado, policy ou função existente.
-- As chaves estrangeiras para organizations, profiles e clients nunca bloqueiam a exclusão de cliente ou usuário.
-- Rollback: supabase/maintenance/rollback_20270121100000.sql
--
-- Modelo de acesso: authenticated só LÊ (RLS por organização + papel). Toda escrita é feita pelo servidor
-- (service_role) depois de autorizar o usuário. Segredos ficam em tabelas sem nenhum grant para authenticated.
-- Toda tabela filha referencia (id, company_id) para que nada aponte para outra empresa.

begin;

do $$ begin
  if to_regprocedure('public.current_profile_role()') is null then
    raise exception 'Pré-requisito ausente: aplique antes 20261214100100_role_permissions.sql';
  end if;
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'Requer PostgreSQL 15 ou superior (servidor: %). Nada foi alterado.', current_setting('server_version');
  end if;
end $$;

-- ─── Empresa ────────────────────────────────────────────────────────────────
create table public.connect_companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid,
  name text not null check (length(trim(name)) between 1 and 200),
  timezone text not null default 'America/Sao_Paulo',
  sending_enabled boolean not null default false,
  emergency_stop boolean not null default false,
  test_mode boolean not null default true,
  test_recipients text[] not null default '{}',
  send_window_start time not null default '08:00',
  send_window_end time not null default '20:00',
  send_days smallint[] not null default '{1,2,3,4,5,6}',          -- 0 = domingo
  marketing_cap_count int not null default 2 check (marketing_cap_count between 0 and 100),
  marketing_cap_days int not null default 7 check (marketing_cap_days between 1 and 90),
  message_retention_days int check (message_retention_days >= 30),  -- null = sem expurgo
  event_retention_days int not null default 30 check (event_retention_days between 1 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, client_id),
  foreign key (client_id, organization_id) references public.clients (id, organization_id) on delete set null (client_id)
);
create trigger connect_companies_updated before update on public.connect_companies for each row execute function public.set_updated_at();

-- ─── Conexões e números ─────────────────────────────────────────────────────
create table public.connect_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  waba_id text not null check (waba_id ~ '^[0-9]{1,32}$'),
  business_id text check (business_id ~ '^[0-9]{1,32}$'),
  name text,
  status text not null default 'PENDING' check (status in ('PENDING','CONNECTED','ERROR','REVOKED','DISCONNECTED')),
  last_error text,
  last_checked_at timestamptz,
  webhooks_subscribed boolean not null default false,
  marketing_status text,               -- marketing_messages_onboarding_status
  token_scopes text[] not null default '{}',
  token_expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
-- Uma conta do WhatsApp só pode estar ativa em uma empresa por vez.
create unique index connect_connections_waba_active on public.connect_connections (waba_id) where status <> 'DISCONNECTED';
create trigger connect_connections_updated before update on public.connect_connections for each row execute function public.set_updated_at();

create table public.connect_connection_secrets (
  connection_id uuid primary key,
  company_id uuid not null,
  token_encrypted text not null,
  pin_encrypted text,
  updated_at timestamptz not null default now(),
  foreign key (connection_id, company_id) references public.connect_connections (id, company_id) on delete cascade
);

create table public.connect_numbers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  connection_id uuid not null,
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{1,32}$'),
  display_phone_number text,
  verified_name text,
  quality_rating text,
  messaging_limit text,
  platform_type text,
  is_on_biz_app boolean not null default false,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','PENDING_REGISTRATION','DISCONNECTED')),
  onboarded_at timestamptz,
  sync_contacts_status text check (sync_contacts_status in ('REQUESTED','RECEIVING','DONE','FAILED','EXPIRED')),
  sync_contacts_request_id text,
  sync_history_status text check (sync_history_status in ('REQUESTED','RECEIVING','DONE','DECLINED','FAILED','EXPIRED','SKIPPED')),
  sync_history_request_id text,
  sync_history_progress int,
  sync_error text,
  next_send_at timestamptz not null default now(),   -- controle de vazão
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (connection_id, company_id) references public.connect_connections (id, company_id) on delete cascade
);

create table public.connect_onboarding_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  user_id uuid not null,
  state_hash text not null unique,
  status text not null default 'OPEN' check (status in ('OPEN','COMPLETED','CANCELLED','FAILED','EXPIRED')),
  current_step text,
  error text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (user_id, organization_id) references public.profiles (id, organization_id) on delete cascade
);

-- ─── Webhooks recebidos ─────────────────────────────────────────────────────
create table public.connect_webhook_events (
  id bigint generated always as identity primary key,
  organization_id uuid,
  company_id uuid,
  dedupe_hash text not null unique,
  field text not null,
  waba_id text,
  phone_number_id text,
  payload jsonb,
  status text not null default 'PENDING' check (status in ('PENDING','PROCESSING','DONE','IGNORED','FAILED','DEAD')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create index connect_webhook_events_queue on public.connect_webhook_events (next_attempt_at) where status in ('PENDING','FAILED','PROCESSING');
create index connect_webhook_events_company on public.connect_webhook_events (company_id, received_at desc);

-- ─── Contatos ───────────────────────────────────────────────────────────────
create table public.connect_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  phone text check (phone ~ '^[0-9]{8,15}$'),
  bsuid text,
  name text,
  source text not null default 'MANUAL',
  external_id text,
  relationship_status text,
  tags text[] not null default '{}',
  custom_fields jsonb not null default '{}',
  birth_date date,
  joined_at date,
  due_at date,
  cancelled_at date,
  unit text,
  region text,
  consultant text,
  purchase_count int not null default 0,
  purchase_total numeric(14,2) not null default 0,
  last_purchase_at timestamptz,
  last_interaction_at timestamptz,
  last_inbound_at timestamptz,
  consent_marketing boolean not null default false,
  consent_utility boolean not null default false,
  opted_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  check (phone is not null or bsuid is not null),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create unique index connect_contacts_phone on public.connect_contacts (company_id, phone) where phone is not null;
create unique index connect_contacts_bsuid on public.connect_contacts (company_id, bsuid) where bsuid is not null;
create unique index connect_contacts_external on public.connect_contacts (company_id, source, external_id) where external_id is not null;
create index connect_contacts_company_created on public.connect_contacts (company_id, created_at desc);
create trigger connect_contacts_updated before update on public.connect_contacts for each row execute function public.set_updated_at();

create table public.connect_consents (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  company_id uuid not null,
  contact_id uuid not null,
  purpose text not null check (purpose in ('MARKETING','UTILITY')),
  granted boolean not null,
  source text not null,
  evidence text,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade
);
create index connect_consents_contact on public.connect_consents (contact_id, created_at desc);

-- Supressão sobrevive à exclusão do contato (chave = telefone ou BSUID).
create table public.connect_suppressions (
  organization_id uuid not null,
  company_id uuid not null,
  identifier text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (company_id, identifier),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);

create table public.connect_contact_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  contact_id uuid not null,
  type text not null check (type ~ '^[a-z][a-z0-9_.]{1,63}$'),
  external_id text,
  data jsonb not null default '{}',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade
);
create unique index connect_contact_events_external on public.connect_contact_events (company_id, type, external_id) where external_id is not null;
create index connect_contact_events_contact on public.connect_contact_events (contact_id, occurred_at desc);

-- ─── Templates, segmentos, campanhas ────────────────────────────────────────
create table public.connect_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  connection_id uuid not null,
  meta_id text not null,
  name text not null,
  language text not null,
  category text not null,
  status text not null,
  quality text,
  rejected_reason text,
  components jsonb not null default '[]',
  archived_at timestamptz,
  synced_at timestamptz not null default now(),
  unique (id, company_id),
  unique (connection_id, name, language),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (connection_id, company_id) references public.connect_connections (id, company_id) on delete cascade
);

create table public.connect_segments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  name text not null,
  kind text not null default 'DYNAMIC' check (kind in ('DYNAMIC','STATIC')),
  definition jsonb not null default '{"op":"AND","rules":[]}',
  member_ids uuid[] not null default '{}',     -- só para STATIC
  excluded_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);

create table public.connect_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  number_id uuid not null,
  template_id uuid not null,
  segment_id uuid,
  name text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','SCHEDULED','PROCESSING','PAUSED','COMPLETED','CANCELLED','FAILED')),
  channel text not null default 'CLOUD' check (channel in ('CLOUD','MARKETING')),
  variables jsonb not null default '{}',
  scheduled_at timestamptz,
  max_recipients int not null default 1000 check (max_recipients between 1 and 200000),
  max_budget numeric(12,2) check (max_budget >= 0),
  unit_cost numeric(10,4) check (unit_cost >= 0),     -- informado pelo operador; é ESTIMATIVA
  recipient_count int not null default 0,
  last_error text,
  created_by uuid,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (number_id, company_id) references public.connect_numbers (id, company_id),
  foreign key (template_id, company_id) references public.connect_templates (id, company_id),
  foreign key (segment_id, company_id) references public.connect_segments (id, company_id)
);

-- ─── Conversas e mensagens (a fila de saída é status = QUEUED) ──────────────
create table public.connect_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  number_id uuid not null,
  contact_id uuid not null,
  status text not null default 'OPEN' check (status in ('OPEN','CLOSED')),
  assigned_to uuid,
  labels text[] not null default '{}',
  unread int not null default 0,
  human_until timestamptz,                 -- enquanto futuro, robô e IA não respondem
  ai_paused boolean not null default false,
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,
  last_preview text,
  unique (id, company_id),
  unique (number_id, contact_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (number_id, company_id) references public.connect_numbers (id, company_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade,
  foreign key (assigned_to, organization_id) references public.profiles (id, organization_id) on delete set null (assigned_to)
);
create index connect_conversations_list on public.connect_conversations (company_id, last_message_at desc);

create table public.connect_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  conversation_id uuid not null,
  author_id uuid,                             -- null = autor excluído
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (conversation_id, company_id) references public.connect_conversations (id, company_id) on delete cascade,
  foreign key (author_id, organization_id) references public.profiles (id, organization_id) on delete set null (author_id)
);

create table public.connect_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  number_id uuid not null,
  contact_id uuid,
  campaign_id uuid,
  direction text not null check (direction in ('IN','OUT')),
  origin text not null check (origin in ('CONTACT','INBOX','CAMPAIGN','AUTOMATION','API','AI','TEST','PHONE_APP','HISTORY')),
  channel text not null default 'CLOUD' check (channel in ('CLOUD','MARKETING')),
  type text not null default 'text',
  body text,
  template_name text,
  template_language text,
  category text,                            -- MARKETING/UTILITY/AUTHENTICATION/SERVICE
  payload jsonb,                            -- corpo do POST enquanto na fila
  wamid text,
  status text not null check (status in ('QUEUED','SENDING','ACCEPTED','SENT','DELIVERED','READ','FAILED','UNKNOWN','CANCELLED','RECEIVED')),
  status_at timestamptz not null default now(),
  error_code int,
  error_message text,
  pricing jsonb,
  dedupe_key text,
  attempts int not null default 0,
  not_before timestamptz not null default now(),
  locked_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (number_id, company_id) references public.connect_numbers (id, company_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade,
  foreign key (campaign_id, company_id) references public.connect_campaigns (id, company_id)
);
create unique index connect_messages_wamid on public.connect_messages (company_id, wamid) where wamid is not null;
create unique index connect_messages_dedupe on public.connect_messages (company_id, dedupe_key) where dedupe_key is not null;
create index connect_messages_queue on public.connect_messages (number_id, not_before) where status = 'QUEUED';
create index connect_messages_thread on public.connect_messages (contact_id, created_at desc);
create index connect_messages_company_created on public.connect_messages (company_id, created_at desc);
create index connect_messages_campaign on public.connect_messages (campaign_id, status) where campaign_id is not null;

create table public.connect_campaign_recipients (
  organization_id uuid not null,
  company_id uuid not null,
  campaign_id uuid not null,
  contact_id uuid not null,
  message_id uuid,
  status text not null default 'PENDING' check (status in ('PENDING','ENQUEUED','SKIPPED','CANCELLED')),
  skip_reason text,
  primary key (campaign_id, contact_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (campaign_id, company_id) references public.connect_campaigns (id, company_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade
);
create index connect_campaign_recipients_pending on public.connect_campaign_recipients (campaign_id) where status = 'PENDING';

-- ─── Automações ─────────────────────────────────────────────────────────────
create table public.connect_automations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  name text not null,
  active boolean not null default false,
  version int not null default 1,
  definition jsonb not null,
  last_scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create trigger connect_automations_updated before update on public.connect_automations for each row execute function public.set_updated_at();

create table public.connect_automation_versions (
  automation_id uuid not null,
  company_id uuid not null,
  version int not null,
  definition jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (automation_id, version),
  foreign key (automation_id, company_id) references public.connect_automations (id, company_id) on delete cascade
);

create table public.connect_automation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  automation_id uuid not null,
  version int not null,
  contact_id uuid not null,
  status text not null default 'WAITING' check (status in ('WAITING','RUNNING','DONE','FAILED','CANCELLED')),
  path int[] not null default '{0}',
  steps_done int not null default 0,
  depth int not null default 0,
  simulated boolean not null default false,
  context jsonb not null default '{}',
  log jsonb not null default '[]',
  dedupe_key text not null,
  next_run_at timestamptz not null default now(),
  locked_at timestamptz,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (automation_id, dedupe_key),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (automation_id, company_id) references public.connect_automations (id, company_id) on delete cascade,
  foreign key (contact_id, company_id) references public.connect_contacts (id, company_id) on delete cascade
);
create index connect_automation_runs_queue on public.connect_automation_runs (next_run_at) where status in ('WAITING','RUNNING');

-- ─── API externa, webhooks de saída, conectores, IA, auditoria ──────────────
create table public.connect_api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);

create table public.connect_outbound_endpoints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  url text not null check (url ~ '^https://'),
  secret_encrypted text not null,
  events text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);

create table public.connect_outbound_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  endpoint_id uuid not null,
  event text not null,
  payload jsonb not null,
  status text not null default 'PENDING' check (status in ('PENDING','SENDING','DONE','FAILED','DEAD')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  response_status int,
  created_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade,
  foreign key (endpoint_id, company_id) references public.connect_outbound_endpoints (id, company_id) on delete cascade
);
create index connect_outbound_deliveries_queue on public.connect_outbound_deliveries (next_attempt_at) where status in ('PENDING','FAILED','SENDING');

create table public.connect_ai_settings (
  company_id uuid primary key,
  organization_id uuid not null,
  enabled boolean not null default false,
  provider text not null default 'anthropic' check (provider in ('anthropic','openai_compatible')),
  model text,
  base_url text check (base_url ~ '^https://'),
  prompt text,
  knowledge text,
  monthly_token_limit int not null default 100000 check (monthly_token_limit >= 0),
  auto_reply boolean not null default false,
  handoff_minutes int not null default 720 check (handoff_minutes between 5 and 10080),
  updated_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create table public.connect_ai_secrets (
  company_id uuid primary key references public.connect_ai_settings (company_id) on delete cascade,
  api_key_encrypted text not null
);
create table public.connect_ai_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  contact_id uuid,
  message_id uuid,
  intent text,
  action text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create index connect_ai_runs_company on public.connect_ai_runs (company_id, created_at desc);

create table public.connect_integrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  kind text not null check (kind in ('SGA','ERP')),
  status text not null default 'PENDING_HOMOLOGATION' check (status in ('PENDING_HOMOLOGATION','ACTIVE','DISABLED','ERROR')),
  config jsonb not null default '{}',
  cursor text,
  last_run_at timestamptz,
  last_error text,
  unique (company_id, kind),
  unique (id, company_id),
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);
create table public.connect_sync_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  integration_id uuid not null,
  status text not null check (status in ('SUCCESS','PARTIAL','FAILED')),
  received int not null default 0,
  created int not null default 0,
  updated int not null default 0,
  failed int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  foreign key (integration_id, company_id) references public.connect_integrations (id, company_id) on delete cascade,
  foreign key (company_id, organization_id) references public.connect_companies (id, organization_id) on delete cascade
);

create table public.connect_audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id),
  company_id uuid,
  actor_id uuid,                            -- null = sistema ou API
  actor_label text,
  action text not null,
  target text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index connect_audit_log_company on public.connect_audit_log (organization_id, created_at desc);

-- ─── RLS e privilégios ──────────────────────────────────────────────────────
-- ADMIN lê tudo; SALES lê só o necessário para atender; segredos: ninguém.
do $$
declare t text; v_roles text;
begin
  foreach t in array array[
    'connect_companies','connect_connections','connect_connection_secrets','connect_numbers','connect_onboarding_sessions',
    'connect_webhook_events','connect_contacts','connect_consents','connect_suppressions','connect_contact_events',
    'connect_templates','connect_segments','connect_campaigns','connect_conversations','connect_notes','connect_messages',
    'connect_campaign_recipients','connect_automations','connect_automation_versions','connect_automation_runs',
    'connect_api_keys','connect_outbound_endpoints','connect_outbound_deliveries','connect_ai_settings','connect_ai_secrets',
    'connect_ai_runs','connect_integrations','connect_sync_runs','connect_audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;

  foreach t in array array[
    'connect_companies','connect_connections','connect_numbers','connect_contacts','connect_consents','connect_suppressions',
    'connect_contact_events','connect_templates','connect_conversations','connect_notes','connect_messages',
    'connect_segments','connect_campaigns','connect_campaign_recipients','connect_automations','connect_automation_versions',
    'connect_automation_runs','connect_ai_settings','connect_ai_runs','connect_integrations','connect_sync_runs',
    'connect_webhook_events','connect_onboarding_sessions','connect_outbound_deliveries','connect_audit_log'
  ] loop
    v_roles := case when t in ('connect_companies','connect_numbers','connect_contacts','connect_consents','connect_suppressions',
      'connect_contact_events','connect_templates','connect_conversations','connect_notes','connect_messages')
      then '''ADMIN'',''SALES''' else '''ADMIN''' end;
    execute format('grant select on public.%I to authenticated', t);
    if t = 'connect_automation_versions' then
      execute format('create policy %I on public.%I for select to authenticated using (public.current_profile_role() = ''ADMIN''
        and exists (select 1 from public.connect_companies c where c.id = company_id and c.organization_id = public.current_profile_organization_id()))', t || '_select', t);
    else
      execute format('create policy %I on public.%I for select to authenticated using (organization_id = public.current_profile_organization_id()
        and public.current_profile_role() in (%s))', t || '_select', t, v_roles);
    end if;
  end loop;
end $$;

-- ─── Filas: reserva atômica (somente service_role) ──────────────────────────
-- Reserva mensagens respeitando a vazão do número (p_interval_ms entre envios) e travas da empresa.
create or replace function public.connect_claim_messages(p_limit int, p_number_interval_ms int default 100)
returns setof public.connect_messages language plpgsql security definer set search_path = public
as $$
begin
  -- SENDING abandonado: o POST pode ter saído; nunca reenviar.
  update connect_messages set status = 'UNKNOWN', status_at = now(), locked_at = null,
         error_message = 'Processo interrompido durante o envio; confira antes de reenviar.'
   where status = 'SENDING' and locked_at < now() - interval '5 minutes';

  return query
  with picked as (
    select m.id from connect_messages m
      join connect_companies c on c.id = m.company_id
      left join connect_campaigns k on k.id = m.campaign_id
     where m.status = 'QUEUED' and m.not_before <= now()
       and c.sending_enabled and not c.emergency_stop
       and (k.id is null or k.status = 'PROCESSING')
     order by m.not_before, m.created_at
     limit greatest(1, least(p_limit, 500))
     for update of m skip locked
  )
  update connect_messages m set status = 'SENDING', locked_at = now(), attempts = m.attempts + 1
    from picked where m.id = picked.id
  returning m.*;
end $$;

create or replace function public.connect_claim_webhooks(p_limit int)
returns setof public.connect_webhook_events language plpgsql security definer set search_path = public
as $$
begin
  return query
  with picked as (
    select e.id from connect_webhook_events e
     where (e.status in ('PENDING','FAILED') and e.next_attempt_at <= now())
        or (e.status = 'PROCESSING' and e.locked_at < now() - interval '5 minutes')
     order by e.id limit greatest(1, least(p_limit, 500)) for update skip locked
  )
  update connect_webhook_events e set status = 'PROCESSING', locked_at = now(), attempts = e.attempts + 1
    from picked where e.id = picked.id
  returning e.*;
end $$;

create or replace function public.connect_claim_runs(p_limit int)
returns setof public.connect_automation_runs language plpgsql security definer set search_path = public
as $$
begin
  return query
  with picked as (
    select r.id from connect_automation_runs r
     where (r.status = 'WAITING' and r.next_run_at <= now())
        or (r.status = 'RUNNING' and r.locked_at < now() - interval '5 minutes')
     order by r.next_run_at limit greatest(1, least(p_limit, 500)) for update skip locked
  )
  update connect_automation_runs r set status = 'RUNNING', locked_at = now(), attempts = r.attempts + 1
    from picked where r.id = picked.id
  returning r.*;
end $$;

create or replace function public.connect_claim_deliveries(p_limit int)
returns setof public.connect_outbound_deliveries language plpgsql security definer set search_path = public
as $$
begin
  return query
  with picked as (
    select d.id from connect_outbound_deliveries d
     where (d.status in ('PENDING','FAILED') and d.next_attempt_at <= now())
        or (d.status = 'SENDING' and d.locked_at < now() - interval '5 minutes')
     order by d.next_attempt_at limit greatest(1, least(p_limit, 200)) for update skip locked
  )
  update connect_outbound_deliveries d set status = 'SENDING', locked_at = now(), attempts = d.attempts + 1
    from picked where d.id = picked.id
  returning d.*;
end $$;

-- Status só avança (webhooks chegam fora de ordem). FAILED não é sobrescrito por SENT atrasado.
create or replace function public.connect_status_rank(p text) returns int language sql immutable as $$
  select case p when 'QUEUED' then 0 when 'SENDING' then 1 when 'UNKNOWN' then 2 when 'ACCEPTED' then 3 when 'SENT' then 4
                when 'FAILED' then 5 when 'DELIVERED' then 6 when 'READ' then 7 else 0 end
$$;

create or replace function public.connect_apply_status(
  p_company uuid, p_wamid text, p_status text, p_at timestamptz, p_error_code int, p_error_message text, p_pricing jsonb
) returns boolean language plpgsql security definer set search_path = public
as $$
declare v_found boolean;
begin
  update connect_messages set
    status = case when connect_status_rank(p_status) > connect_status_rank(status) then p_status else status end,
    status_at = case when connect_status_rank(p_status) > connect_status_rank(status) then p_at else status_at end,
    delivered_at = case when p_status in ('DELIVERED','READ') then coalesce(delivered_at, p_at) else delivered_at end,
    read_at = case when p_status = 'READ' then coalesce(read_at, p_at) else read_at end,
    error_code = coalesce(p_error_code, error_code),
    error_message = coalesce(p_error_message, error_message),
    pricing = coalesce(p_pricing, pricing)
   where company_id = p_company and wamid = p_wamid and direction = 'OUT';
  get diagnostics v_found = row_count;
  return v_found;
end $$;

-- Indicadores por empresa (evita contar no frontend).
create or replace function public.connect_metrics(p_company uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'contacts', (select count(*) from connect_contacts where company_id = p_company),
    'campaigns', (select count(*) from connect_campaigns where company_id = p_company and created_at >= p_from and created_at < p_to),
    'active_automations', (select count(*) from connect_automations where company_id = p_company and active),
    'opt_outs', (select count(*) from connect_contacts where company_id = p_company and opted_out_at >= p_from and opted_out_at < p_to),
    'replies', (select count(*) from connect_messages where company_id = p_company and direction = 'IN' and origin = 'CONTACT' and created_at >= p_from and created_at < p_to),
    'reply_contacts', (select count(distinct i.contact_id) from connect_messages i where i.company_id = p_company and i.direction = 'IN' and i.origin = 'CONTACT'
        and i.created_at >= p_from and i.created_at < p_to and exists (select 1 from connect_messages o where o.contact_id = i.contact_id and o.direction = 'OUT' and o.accepted_at < i.created_at and o.accepted_at >= p_from)),
    'recipients', (select count(distinct contact_id) from connect_messages where company_id = p_company and direction = 'OUT' and accepted_at >= p_from and accepted_at < p_to),
    'by_number', coalesce((select jsonb_agg(x) from (
        select number_id,
          count(*) filter (where accepted_at is not null) as accepted,
          count(*) filter (where delivered_at is not null) as delivered,
          count(*) filter (where read_at is not null) as read,
          count(*) filter (where status = 'FAILED') as failed,
          count(*) filter (where status = 'UNKNOWN') as unknown,
          count(*) filter (where pricing->>'billable' = 'true') as billable
        from connect_messages
        where company_id = p_company and direction = 'OUT' and origin not in ('PHONE_APP','HISTORY') and created_at >= p_from and created_at < p_to
        group by number_id) x), '[]'::jsonb)
  )
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'connect_claim_messages(int,int)','connect_claim_webhooks(int)','connect_claim_runs(int)','connect_claim_deliveries(int)',
    'connect_status_rank(text)','connect_apply_status(uuid,text,text,timestamptz,int,text,jsonb)','connect_metrics(uuid,timestamptz,timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

commit;
