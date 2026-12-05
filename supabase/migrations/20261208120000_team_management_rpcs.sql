-- RPCs de gestão de equipe (CLAUDE.md "Central de configurações" §4 —
-- Equipe e permissões). Mesmo padrão de segurança já usado em
-- upsert_meta_marketing_integration/update_organization_settings:
-- SECURITY DEFINER, search_path vazio, ADMIN resolvido via auth.uid()
-- (nunca confiado do client), nenhuma policy de INSERT/UPDATE em
-- profiles — estas RPCs são o único caminho de escrita.
--
-- admin_create_team_member_profile: o convite em si (criação do usuário
-- em auth.users + link de acesso) é feito em TS via Supabase Auth Admin
-- API (lib/team/mutations.ts, createAdminClient) — SQL não tem acesso a
-- isso. Esta RPC só vincula o profile (organization_id sempre o do
-- ADMIN que chama, nunca do client) depois que o usuário já existe em
-- auth.users.
create or replace function public.admin_create_team_member_profile(
  p_user_id uuid,
  p_name text,
  p_email text,
  p_role public.user_role
) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_org_id uuid;
  v_caller_active boolean;
  v_caller_role public.user_role;
  v_row public.profiles;
begin
  v_caller_id := auth.uid();

  select organization_id, active, role
    into v_caller_org_id, v_caller_active, v_caller_role
    from public.profiles where id = v_caller_id;
  if v_caller_org_id is null or not v_caller_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;
  if v_caller_role <> 'ADMIN' then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  insert into public.profiles (id, organization_id, name, email, role, active)
  values (p_user_id, v_caller_org_id, p_name, p_email, p_role, true)
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.admin_create_team_member_profile(uuid, text, text, public.user_role) from public;
revoke execute on function public.admin_create_team_member_profile(uuid, text, text, public.user_role) from anon;
revoke execute on function public.admin_create_team_member_profile(uuid, text, text, public.user_role) from service_role;
grant execute on function public.admin_create_team_member_profile(uuid, text, text, public.user_role) to authenticated;

-- admin_update_team_member: edita nome/role/ativo de um profile da MESMA
-- organização do ADMIN que chama. Protege contra:
--   (a) editar um profile de outra organização (QARVON_TEAM_MEMBER_NOT_FOUND);
--   (b) deixar a organização sem nenhum ADMIN ativo
--       (QARVON_LAST_ADMIN_PROTECTED) — conta os OUTROS ADMINs ativos
--       (exclui o próprio alvo da contagem) antes de aplicar a mudança;
--       cobre tanto rebaixar o próprio role quanto se autodesativar.
-- Elevação de privilégio por quem não é ADMIN já é impossível: só ADMIN
-- pode chamar esta função (checado logo abaixo).
create or replace function public.admin_update_team_member(
  p_profile_id uuid,
  p_name text,
  p_role public.user_role,
  p_active boolean
) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_org_id uuid;
  v_caller_active boolean;
  v_caller_role public.user_role;
  v_target public.profiles;
  v_other_active_admins integer;
  v_row public.profiles;
begin
  v_caller_id := auth.uid();

  select organization_id, active, role
    into v_caller_org_id, v_caller_active, v_caller_role
    from public.profiles where id = v_caller_id;
  if v_caller_org_id is null or not v_caller_active then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;
  if v_caller_role <> 'ADMIN' then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select * into v_target from public.profiles where id = p_profile_id;
  if v_target is null or v_target.organization_id <> v_caller_org_id then
    perform public.raise_qarvon_error('QARVON_TEAM_MEMBER_NOT_FOUND');
  end if;

  if v_target.role = 'ADMIN' and (p_role <> 'ADMIN' or not p_active) then
    select count(*) into v_other_active_admins
      from public.profiles
      where organization_id = v_caller_org_id
        and role = 'ADMIN'
        and active
        and id <> p_profile_id;
    if v_other_active_admins = 0 then
      perform public.raise_qarvon_error('QARVON_LAST_ADMIN_PROTECTED');
    end if;
  end if;

  update public.profiles
  set name = p_name,
      role = p_role,
      active = p_active
  where id = p_profile_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.admin_update_team_member(uuid, text, public.user_role, boolean) from public;
revoke execute on function public.admin_update_team_member(uuid, text, public.user_role, boolean) from anon;
revoke execute on function public.admin_update_team_member(uuid, text, public.user_role, boolean) from service_role;
grant execute on function public.admin_update_team_member(uuid, text, public.user_role, boolean) to authenticated;
