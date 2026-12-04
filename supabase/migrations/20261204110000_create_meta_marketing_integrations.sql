-- Configuração/credenciais da Meta Marketing API por organização
-- (docs/specs/03-meta-marketing.md §10, docs/META_SETUP.md). Módulo
-- independente da Meta Conversions API (docs/ARCHITECTURE.md §18) — não
-- compartilha tabela nem credencial, mas reaproveita a MESMA estrutura de
-- criptografia já validada em 20260907100230_create_meta_integrations.sql
-- e 20260907100310/320_create_meta_integration_functions.sql: pgcrypto
-- (pgp_sym_encrypt/decrypt), chave só em memória do processo Next.js
-- (META_TOKEN_ENCRYPTION_KEY, variável de ambiente já existente —
-- reaproveitada porque é infraestrutura de cifragem, não uma credencial
-- do provedor; o token da Marketing API em si fica em uma tabela própria,
-- nunca em meta_integration_secrets), e RPCs SECURITY DEFINER que nunca
-- devolvem o token em texto puro ao client (só has_access_token).
--
-- Separação, mesmo motivo da Conversions API: meta_marketing_integrations
-- guarda configuração não sensível; meta_marketing_secrets guarda só o
-- token cifrado.
create table public.meta_marketing_integrations (
  organization_id uuid primary key references public.organizations (id),
  api_version text not null default 'v24.0',
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger meta_marketing_integrations_set_updated_at
  before update on public.meta_marketing_integrations
  for each row
  execute function public.set_updated_at();

alter table public.meta_marketing_integrations enable row level security;
-- Nenhuma policy: RLS habilitada sem policy nega acesso total via
-- PostgREST; leitura/escrita só através das RPCs SECURITY DEFINER abaixo.

create table public.meta_marketing_secrets (
  organization_id uuid primary key references public.organizations (id),
  access_token_encrypted bytea,
  updated_at timestamptz not null default now()
);

create trigger meta_marketing_secrets_set_updated_at
  before update on public.meta_marketing_secrets
  for each row
  execute function public.set_updated_at();

alter table public.meta_marketing_secrets enable row level security;
-- Nenhuma policy — nem sequer uma RPC devolve esta tabela inteira; só
-- get_meta_marketing_access_token (service_role, só decifra e usa
-- internamente), igual ao padrão da Conversions API.
