-- Persistência de alertas (docs/specs/03-meta-marketing.md §8: "evitar
-- duplicidade/excesso de notificação"). Sem esta tabela, o dashboard
-- recalculava os mesmos alertas a cada carregamento de página sem
-- nenhuma noção de "já visto antes" — dedupeAlerts() em
-- lib/meta-marketing/alerts.ts só colapsa duplicatas DENTRO de uma
-- mesma chamada, nunca entre execuções diferentes.
--
-- Identidade de um alerta = (organization_id, client_id, type,
-- context_key). No máximo UMA linha ATIVA (resolved_at is null) por
-- identidade — o índice único parcial abaixo garante isso; a RPC
-- record_meta_marketing_alerts decide se uma avaliação é a MESMA
-- ocorrência ainda ativa (atualiza last_seen_at) ou uma nova (insere).
-- Uma ocorrência que deixa de ser avaliada (condição não é mais
-- verdadeira) é marcada resolved_at, nunca apagada — histórico completo,
-- mesmo raciocínio de não destruir histórico (CLAUDE.md §6).
create table public.meta_marketing_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  client_id uuid not null,

  type text not null,
  context_key text not null,
  severity text not null check (severity in ('INFO', 'WARNING', 'CRITICAL')),
  message text not null,

  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,

  constraint meta_marketing_alerts_resolved_after_first_seen
    check (resolved_at is null or resolved_at >= first_seen_at),

  constraint meta_marketing_alerts_client_same_organization
    foreign key (client_id, organization_id)
    references public.clients (id, organization_id)
);

create unique index meta_marketing_alerts_one_active_per_identity
  on public.meta_marketing_alerts (organization_id, client_id, type, context_key)
  where resolved_at is null;

create index meta_marketing_alerts_organization_id_client_id_idx
  on public.meta_marketing_alerts (organization_id, client_id, resolved_at);

alter table public.meta_marketing_alerts enable row level security;

create policy meta_marketing_alerts_select_own_org
  on public.meta_marketing_alerts
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- Nenhuma policy de insert/update/delete para "authenticated": toda
-- escrita passa pela RPC record_meta_marketing_alerts (security definer,
-- abaixo) — nunca um upsert direto do client, porque a regra "no máximo
-- uma linha ativa por identidade, resolve as que saíram da lista" precisa
-- ser atômica (mesmo raciocínio de create_budget_period, CLAUDE.md §9).

-- record_meta_marketing_alerts: recebe a lista de alertas avaliados AGORA
-- para um cliente (jsonb: [{"type", "context_key", "severity",
-- "message"}, ...]) e sincroniza o estado persistido:
--  - cada alerta da lista: INSERT se é uma identidade nova, ou mantém a
--    linha ativa existente (last_seen_at/severity/message atualizados);
--  - qualquer linha ativa deste cliente cuja identidade NÃO está na
--    lista: marcada resolved_at = now() (a condição deixou de valer).
create or replace function public.record_meta_marketing_alerts(
  p_client_id uuid,
  p_alerts jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_profile_active boolean;
  v_alert jsonb;
  v_keys text[] := array[]::text[];
begin
  v_organization_id := public.current_profile_organization_id();
  select profiles.active into v_profile_active from public.profiles where id = auth.uid();
  if v_organization_id is null or not coalesce(v_profile_active, false) then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if not exists (
    select 1 from public.clients where id = p_client_id and organization_id = v_organization_id
  ) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  for v_alert in select * from jsonb_array_elements(coalesce(p_alerts, '[]'::jsonb))
  loop
    if v_alert->>'type' is null or v_alert->>'context_key' is null
      or v_alert->>'severity' is null or v_alert->>'message' is null then
      perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
    end if;

    v_keys := array_append(v_keys, (v_alert->>'type') || ':' || (v_alert->>'context_key'));

    insert into public.meta_marketing_alerts (
      organization_id, client_id, type, context_key, severity, message
    )
    values (
      v_organization_id, p_client_id,
      v_alert->>'type', v_alert->>'context_key', v_alert->>'severity', v_alert->>'message'
    )
    on conflict (organization_id, client_id, type, context_key) where resolved_at is null
    do update set
      last_seen_at = now(),
      severity = excluded.severity,
      message = excluded.message;
  end loop;

  update public.meta_marketing_alerts
    set resolved_at = now()
    where organization_id = v_organization_id
      and client_id = p_client_id
      and resolved_at is null
      and (type || ':' || context_key) <> all (v_keys);
end;
$$;

revoke execute on function public.record_meta_marketing_alerts(uuid, jsonb) from public;
revoke execute on function public.record_meta_marketing_alerts(uuid, jsonb) from anon;
revoke execute on function public.record_meta_marketing_alerts(uuid, jsonb) from service_role;
grant execute on function public.record_meta_marketing_alerts(uuid, jsonb) to authenticated;
