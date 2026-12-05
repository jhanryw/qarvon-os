-- RPCs da conexão Google Calendar — cada profile só gerencia a própria
-- conexão (nunca a de outro usuário, mesmo dentro da mesma organização,
-- diferente das RPCs de integração Meta que são restritas a ADMIN: aqui
-- "quem pode editar" é "o próprio dono do e-mail do Google").

-- Chamada pelo callback OAuth (app/api/google/oauth/callback) depois de
-- trocar o code pelo refresh_token — sempre com createAdminClient
-- (server-only), nunca pelo client direto.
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
  values (p_profile_id, public.pgp_sym_encrypt(p_refresh_token, p_encryption_key))
  on conflict (profile_id) do update
    set refresh_token_encrypted = excluded.refresh_token_encrypted,
        updated_at = now();
end;
$$;

revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from public;
revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from anon;
revoke execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) from authenticated;
grant execute on function public.upsert_google_calendar_connection(uuid, uuid, text, text, text, text) to service_role;

-- Único caminho de leitura do refresh_token em texto puro — service_role,
-- usado por lib/google/oauth.ts para obter um access_token novo a cada
-- chamada à API do Google (nunca cacheamos o access_token no banco).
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

  return public.pgp_sym_decrypt(v_encrypted, p_encryption_key);
end;
$$;

revoke execute on function public.get_google_refresh_token(uuid, text) from public;
revoke execute on function public.get_google_refresh_token(uuid, text) from anon;
revoke execute on function public.get_google_refresh_token(uuid, text) from authenticated;
grant execute on function public.get_google_refresh_token(uuid, text) to service_role;

-- Desconexão: apaga o segredo (nunca basta marcar revoked_at — o token
-- cifrado não deve continuar existindo depois que o usuário pede para
-- desconectar) e marca a conexão como revogada. O próprio usuário chama
-- esta RPC (não precisa de service_role: só afeta a própria linha).
create or replace function public.disconnect_google_calendar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := auth.uid();
begin
  if v_profile_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  delete from public.google_calendar_secrets where profile_id = v_profile_id;

  update public.google_calendar_connections
    set revoked_at = now()
    where profile_id = v_profile_id;
end;
$$;

revoke execute on function public.disconnect_google_calendar() from public;
revoke execute on function public.disconnect_google_calendar() from anon;
revoke execute on function public.disconnect_google_calendar() from service_role;
grant execute on function public.disconnect_google_calendar() to authenticated;

-- Chamada pelo backend quando uma chamada à API do Google falha com
-- invalid_grant (autorização revogada pelo usuário no lado do Google, fora
-- do Qarvon OS) — marca o erro sem apagar a linha, para a UI distinguir
-- "nunca conectou" de "conectou e a autorização caiu".
create or replace function public.mark_google_calendar_auth_error(
  p_profile_id uuid
) returns void
language sql
security definer
set search_path = ''
as $$
  update public.google_calendar_connections
    set last_auth_error_at = now()
    where profile_id = p_profile_id;
$$;

revoke execute on function public.mark_google_calendar_auth_error(uuid) from public;
revoke execute on function public.mark_google_calendar_auth_error(uuid) from anon;
revoke execute on function public.mark_google_calendar_auth_error(uuid) from authenticated;
grant execute on function public.mark_google_calendar_auth_error(uuid) to service_role;
