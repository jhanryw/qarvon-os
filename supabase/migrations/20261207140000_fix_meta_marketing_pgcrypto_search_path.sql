-- Corrige resolução de pgp_sym_encrypt/pgp_sym_decrypt nas RPCs da Meta
-- Marketing API quando a extensão pgcrypto está instalada no schema
-- `extensions` (padrão do Supabase self-hosted) em vez de `public`.
--
-- Anteriormente, `set search_path = ''` + `public.pgp_sym_encrypt(...)`
-- falhava com SQLSTATE 42883 ("function public.pgp_sym_encrypt(text, text)
-- does not exist") caso `pgcrypto` já existisse em `extensions` antes da
-- migration 20260903120000_extensions_and_helpers.sql (caso em que
-- `create extension if not exists pgcrypto` é no-op e não cria wrappers
-- em `public`).
--
-- Com `set search_path = pg_catalog, public, extensions` e todas as
-- tabelas/funções de negócio explicitamente qualificadas em `public.*` /
-- `auth.*`, apenas `pgp_sym_encrypt` e `pgp_sym_decrypt` são resolvidos
-- tanto em `public` quanto em `extensions`, preservando o isolamento e
-- exatamente as mesmas assinaturas e permissões.

create or replace function public.upsert_meta_marketing_integration(
  p_api_version text,
  p_access_token text,
  p_encryption_key text,
  p_active boolean
) returns table (
  api_version text,
  active boolean,
  has_access_token boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_profile_role public.user_role;
  v_existing public.meta_marketing_integrations;
  v_has_existing_token boolean;
  v_final_api_version text;
  v_final_active boolean;
  v_has_token boolean;
  v_row public.meta_marketing_integrations;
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
    from public.meta_marketing_integrations
    where organization_id = v_organization_id
    for update;

  select (access_token_encrypted is not null) into v_has_existing_token
    from public.meta_marketing_secrets
    where organization_id = v_organization_id
    for update;

  v_final_api_version := coalesce(p_api_version, v_existing.api_version, 'v24.0');
  v_final_active := coalesce(p_active, v_existing.active, false);
  v_has_token := (p_access_token is not null) or coalesce(v_has_existing_token, false);

  if v_final_active and not v_has_token then
    perform public.raise_qarvon_error('QARVON_META_MARKETING_CREDENTIALS_REQUIRED');
  end if;

  insert into public.meta_marketing_integrations (organization_id, api_version, active)
  values (v_organization_id, v_final_api_version, v_final_active)
  on conflict (organization_id) do update
    set api_version = excluded.api_version,
        active = excluded.active
  returning * into v_row;

  if p_access_token is not null then
    insert into public.meta_marketing_secrets (organization_id, access_token_encrypted)
    values (v_organization_id, pgp_sym_encrypt(p_access_token, p_encryption_key))
    on conflict (organization_id) do update
      set access_token_encrypted = excluded.access_token_encrypted,
          updated_at = now();
  end if;

  return query select v_row.api_version, v_row.active, v_has_token;
end;
$$;

revoke execute on function public.upsert_meta_marketing_integration(text, text, text, boolean) from public;
revoke execute on function public.upsert_meta_marketing_integration(text, text, text, boolean) from anon;
revoke execute on function public.upsert_meta_marketing_integration(text, text, text, boolean) from service_role;
grant execute on function public.upsert_meta_marketing_integration(text, text, text, boolean) to authenticated;

create or replace function public.get_meta_marketing_access_token(
  p_organization_id uuid,
  p_encryption_key text
) returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_encrypted bytea;
begin
  select access_token_encrypted into v_encrypted
    from public.meta_marketing_secrets
    where organization_id = p_organization_id;

  if v_encrypted is null then
    return null;
  end if;

  return pgp_sym_decrypt(v_encrypted, p_encryption_key);
end;
$$;

revoke execute on function public.get_meta_marketing_access_token(uuid, text) from public;
revoke execute on function public.get_meta_marketing_access_token(uuid, text) from anon;
revoke execute on function public.get_meta_marketing_access_token(uuid, text) from authenticated;
grant execute on function public.get_meta_marketing_access_token(uuid, text) to service_role;
