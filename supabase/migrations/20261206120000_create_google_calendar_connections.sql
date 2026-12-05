-- Conexão individual de cada usuário com o Google Calendar via OAuth
-- (docs/specs/06-scheduling.md, Fase 5). Um profile tem no máximo uma
-- conexão ativa — refresh_token cifrado com o MESMO padrão de
-- meta_marketing_secrets (pgcrypto pgp_sym_encrypt/decrypt,
-- GOOGLE_TOKEN_ENCRYPTION_KEY só em memória do processo Next.js, nunca no
-- banco). access_token NÃO é persistido: é de curta duração (~1h) e sempre
-- obtido on-demand a partir do refresh_token (lib/google/oauth.ts) — evita
-- guardar dois segredos quando um já basta.
--
-- Separação configuração/segredo, mesmo motivo de meta_marketing_integrations
-- vs. meta_marketing_secrets: google_calendar_connections guarda metadata
-- não sensível (pode ter policy de SELECT); google_calendar_secrets guarda
-- só o token cifrado (sem nenhuma policy, só RPC SECURITY DEFINER).
create table public.google_calendar_connections (
  profile_id uuid primary key references public.profiles (id),
  organization_id uuid not null references public.organizations (id),
  google_email text,
  calendar_id text not null default 'primary',
  scope text not null,
  connected_at timestamptz not null default now(),
  revoked_at timestamptz,
  -- Preenchido quando uma chamada à API do Google falha com erro de
  -- autorização revogada (invalid_grant) — permite a UI mostrar "reconectar"
  -- sem esperar o usuário descobrir sozinho que parou de funcionar.
  last_auth_error_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint google_calendar_connections_id_organization_id_key
    unique (profile_id, organization_id),

  constraint google_calendar_connections_profile_same_organization
    foreign key (profile_id, organization_id)
    references public.profiles (id, organization_id)
);

create trigger google_calendar_connections_set_updated_at
  before update on public.google_calendar_connections
  for each row
  execute function public.set_updated_at();

alter table public.google_calendar_connections enable row level security;

-- Cada usuário vê sua própria conexão (e as da sua organização, para a
-- agenda consolidada mostrar quem já conectou); nunca token algum aqui.
create policy google_calendar_connections_select_same_organization
  on public.google_calendar_connections
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- Sem policy de insert/update/delete para authenticated: a conexão
-- (incluindo revogação) é sempre consequência do fluxo OAuth server-side
-- (app/api/google/oauth/callback, lib/google/disconnect.ts via
-- createAdminClient), nunca uma escrita direta do client.

create table public.google_calendar_secrets (
  profile_id uuid primary key references public.profiles (id),
  refresh_token_encrypted bytea not null,
  updated_at timestamptz not null default now()
);

create trigger google_calendar_secrets_set_updated_at
  before update on public.google_calendar_secrets
  for each row
  execute function public.set_updated_at();

alter table public.google_calendar_secrets enable row level security;
-- Nenhuma policy — só get_google_refresh_token (service_role) decifra,
-- igual ao padrão da Meta.
