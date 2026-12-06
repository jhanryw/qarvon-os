-- Corrige a mesma falha de resolução de pgp_sym_encrypt/pgp_sym_decrypt
-- já corrigida para a Meta Marketing API em
-- 20261207140000_fix_meta_marketing_pgcrypto_search_path.sql — confirmada
-- em produção pelo diagnóstico exato do Google OAuth:
--
--   code: '42883'
--   message: 'function public.pgp_sym_encrypt(text, text) does not exist'
--
-- A extensão pgcrypto está instalada no schema `extensions` desta
-- instância Supabase self-hosted (confirmado anteriormente), não em
-- `public`. As funções abaixo usam `set search_path = ''` (sem resolução
-- implícita de schema — mais seguro) e chamavam `public.pgp_sym_encrypt`/
-- `public.pgp_sym_decrypt` explicitamente qualificados para `public`, que
-- nunca teve a extensão instalada nesta instância.
--
-- Nenhuma outra linha muda: mesmas assinaturas, mesmos grants, mesmo
-- SECURITY DEFINER, mesmo search_path restrito, mesmo isolamento entre
-- organizações, nenhum token existente é tocado (isto só recria as
-- funções via CREATE OR REPLACE — a sintaxe exige o corpo inteiro, mas a
-- única mudança real é a qualificação de schema de pgp_sym_encrypt/
-- pgp_sym_decrypt).
--
-- Auditoria global (item 4 do pedido do proprietário): buscando
-- `pgp_sym_encrypt`/`pgp_sym_decrypt` em todas as migrations deste
-- repositório, além do Google Calendar (o problema relatado), foram
-- encontradas MAIS DUAS funções com a mesma falha, nunca corrigidas
-- quando a Meta Marketing API foi corrigida em 20261207140000 — a
-- correção anterior tratou só meta_marketing_integrations/
-- meta_marketing_secrets (a integração mais nova, Fase 2), e não
-- meta_integrations/meta_integration_secrets (a integração MAIS ANTIGA,
-- a Meta Conversions API — CAPI — de
-- 20260907100310_create_meta_integration_functions.sql e
-- 20260907100320_create_meta_secret_functions.sql). Essa integração
-- estaria com o MESMO bug em produção (falha silenciosa ao salvar/ler o
-- token do Pixel) mesmo depois da correção da Marketing API — corrigida
-- aqui também, pelo mesmo motivo e com a mesma técnica.
--
-- Depois desta migration, uma busca por `public\.pgp_sym_` em
-- `supabase/migrations/*.sql` só deve aparecer em comentários/migrations
-- antigas já substituídas por CREATE OR REPLACE mais recente — nunca em
-- uma função ainda vigente.

-- ---------------------------------------------------------------------
-- Google Calendar (20261206120100_create_google_calendar_connection_functions.sql)
-- ---------------------------------------------------------------------

create or replace function public.upsert_google_calendar_connection(
  p_profile_id uuid,
  p_organization_id uuid,
  p_google_email text,
  p_scope text,
  p_refresh_token text,
  p_encryption_key text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_refresh_token is null or length(p_encryption_key) = 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  insert into public.google_calendar_connections
    (profile_id, organization_id, google_email, scope, connected_at, revoked_at, last_auth_error_at)
  values
    (p_profile_id, p_organization_id, p_google_email, p_scope, now(), null, null)
  on conflict (profile_id) do update
    set organization_id = excluded.organization_id,
        google_email = excluded.google_email,
        scope = excluded.scope,
        connected_at = now(),
        revoked_at = null,
        last_auth_error_at = null;

  insert into public.google_calendar_secrets (profile_id, refresh_token_encrypted)
  values (p_profile_id, extensions.pgp_sym_encrypt(p_refresh_token, p_encryption_key))
  on conflict (profile_id) do update
    set refresh_token_encrypted = excluded.refresh_token_encrypted,
        updated_at = now();
end;
$$;

revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from public;
revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from anon;
revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from authenticated;
grant execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) to service_role;

create or replace function public.get_google_refresh_token(
  p_profile_id uuid,
  p_encryption_key text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encrypted bytea;
begin
  select refresh_token_encrypted into v_encrypted
    from public.google_calendar_secrets
    where profile_id = p_profile_id;

  if v_encrypted is null then
    return null;
  end if;

  return extensions.pgp_sym_decrypt(v_encrypted, p_encryption_key);
end;
$$;

revoke execute on function public.get_google_refresh_token(uuid, text) from public;
revoke execute on function public.get_google_refresh_token(uuid, text) from anon;
revoke execute on function public.get_google_refresh_token(uuid, text) from authenticated;
grant execute on function public.get_google_refresh_token(uuid, text) to service_role;

-- ---------------------------------------------------------------------
-- Meta Conversions API (CAPI) — integração mais antiga, encontrada na
-- auditoria global com a mesma falha nunca corrigida.
-- (20260907100310_create_meta_integration_functions.sql /
--  20260907100320_create_meta_secret_functions.sql)
-- ---------------------------------------------------------------------

create or replace function public.upsert_meta_integration(
  p_pixel_id text,
  p_access_token text,
  p_encryption_key text,
  p_conversion_value_mode public.meta_conversion_value_mode,
  p_active boolean
) returns table (
  pixel_id text,
  conversion_value_mode public.meta_conversion_value_mode,
  active boolean,
  has_access_token boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_profile_role public.user_role;
  v_existing public.meta_integrations;
  v_has_existing_token boolean;
  v_final_pixel_id text;
  v_final_mode public.meta_conversion_value_mode;
  v_final_active boolean;
  v_has_token boolean;
  v_row public.meta_integrations;
begin
  v_profile_id := auth.uid();

  select organization_id, profiles.active, role
    into v_organization_id, v_profile_active, v_profile_role
    from public.profiles where id = v_profile_id;
  if v_organization_id is null or not v_profile_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;
  if v_profile_role <> 'ADMIN' then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_access_token is not null and (p_encryption_key is null or length(p_encryption_key) = 0) then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_existing
    from public.meta_integrations
    where organization_id = v_organization_id
    for update;

  select (access_token_encrypted is not null) into v_has_existing_token
    from public.meta_integration_secrets
    where organization_id = v_organization_id
    for update;

  v_final_pixel_id := coalesce(p_pixel_id, v_existing.pixel_id);
  v_final_mode := coalesce(p_conversion_value_mode, v_existing.conversion_value_mode, 'TCV');
  v_final_active := coalesce(p_active, v_existing.active, false);
  v_has_token := (p_access_token is not null) or coalesce(v_has_existing_token, false);

  if v_final_active and (v_final_pixel_id is null or not v_has_token) then
    perform public.raise_qarvon_error('QARVON_META_CREDENTIALS_REQUIRED');
  end if;

  insert into public.meta_integrations (
    organization_id, pixel_id, conversion_value_mode, active
  ) values (
    v_organization_id, v_final_pixel_id, v_final_mode, v_final_active
  )
  on conflict (organization_id) do update
    set pixel_id = excluded.pixel_id,
        conversion_value_mode = excluded.conversion_value_mode,
        active = excluded.active
  returning * into v_row;

  if p_access_token is not null then
    insert into public.meta_integration_secrets (organization_id, access_token_encrypted)
    values (v_organization_id, extensions.pgp_sym_encrypt(p_access_token, p_encryption_key))
    on conflict (organization_id) do update
      set access_token_encrypted = excluded.access_token_encrypted,
          updated_at = now();
  end if;

  return query select v_row.pixel_id, v_row.conversion_value_mode, v_row.active, v_has_token;
end;
$$;

revoke execute on function public.upsert_meta_integration(text, text, text, public.meta_conversion_value_mode, boolean) from public;
revoke execute on function public.upsert_meta_integration(text, text, text, public.meta_conversion_value_mode, boolean) from anon;
revoke execute on function public.upsert_meta_integration(text, text, text, public.meta_conversion_value_mode, boolean) from service_role;
grant execute on function public.upsert_meta_integration(text, text, text, public.meta_conversion_value_mode, boolean) to authenticated;

create or replace function public.get_meta_access_token(
  p_organization_id uuid,
  p_encryption_key text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encrypted bytea;
begin
  select access_token_encrypted into v_encrypted
    from public.meta_integration_secrets
    where organization_id = p_organization_id;

  if v_encrypted is null then
    return null;
  end if;

  return extensions.pgp_sym_decrypt(v_encrypted, p_encryption_key);
end;
$$;

revoke execute on function public.get_meta_access_token(uuid, text) from public;
revoke execute on function public.get_meta_access_token(uuid, text) from anon;
revoke execute on function public.get_meta_access_token(uuid, text) from authenticated;
grant execute on function public.get_meta_access_token(uuid, text) to service_role;
