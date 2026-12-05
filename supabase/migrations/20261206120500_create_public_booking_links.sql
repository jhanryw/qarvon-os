-- Link seguro de agendamento público, emitido depois que o formulário
-- comercial qualifica o lead (docs/specs/06-scheduling.md) — "identificador
-- seguro vinculado ao lead, sem exposição de dados pessoais na URL".
--
-- Mesmo padrão de integration_credentials.token_hash: o token em texto
-- puro nunca é persistido, só HMAC-SHA256(INTEGRATION_TOKEN_PEPPER, token)
-- calculado em TypeScript (lib/scheduling/tokens.ts) — reaproveitado
-- porque é a MESMA categoria de segredo (token opaco de URL pública
-- verificado por hash), não uma credencial de provedor que precisasse de
-- pepper próprio (CLAUDE.md §17, evitar duplicar infraestrutura).
create type public.public_booking_link_status as enum ('PENDING', 'USED', 'EXPIRED', 'CANCELLED');

create table public.public_booking_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lead_id uuid not null,
  token_hash text not null,
  status public.public_booking_link_status not null default 'PENDING',
  expires_at timestamptz not null,
  appointment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint public_booking_links_token_hash_key unique (token_hash),

  constraint public_booking_links_lead_same_organization
    foreign key (lead_id, organization_id)
    references public.leads (id, organization_id),
  constraint public_booking_links_appointment_same_organization
    foreign key (appointment_id, organization_id)
    references public.appointments (id, organization_id)
);

create trigger public_booking_links_set_updated_at
  before update on public.public_booking_links
  for each row
  execute function public.set_updated_at();

create index public_booking_links_lead_id_idx on public.public_booking_links (lead_id);

alter table public.public_booking_links enable row level security;

-- Visível na UI interna (ex.: "link de agendamento já enviado para este
-- lead"), mas nunca token_hash em claro para ninguém reconstituir — não é
-- segredo reversível de qualquer forma, só verificável, mas mesmo assim
-- não há motivo para expor o hash a um client comum.
create policy public_booking_links_select_own_org
  on public.public_booking_links
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- Sem policy de insert/update/delete para authenticated nem para anon:
-- emissão/consumo do link são sempre RPCs SECURITY DEFINER
-- (issue_public_booking_link, book_public_appointment) — a página pública
-- não tem sessão autenticada (é "anon" do ponto de vista do Supabase).

-- Tokens de ação por e-mail (cancelar/reagendar) — mesmo padrão de hash,
-- um token por ação, de uso único.
create type public.appointment_action_kind as enum ('CANCEL', 'RESCHEDULE');

create table public.appointment_action_tokens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  appointment_id uuid not null,
  action public.appointment_action_kind not null,
  token_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),

  constraint appointment_action_tokens_token_hash_key unique (token_hash),

  constraint appointment_action_tokens_appointment_same_organization
    foreign key (appointment_id, organization_id)
    references public.appointments (id, organization_id)
);

create index appointment_action_tokens_appointment_id_idx on public.appointment_action_tokens (appointment_id);

alter table public.appointment_action_tokens enable row level security;
-- Nenhuma policy: só usados via RPC SECURITY DEFINER a partir do link do
-- e-mail de confirmação (sem sessão autenticada, igual aos booking links).
