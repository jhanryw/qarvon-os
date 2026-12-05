-- Campos cadastrais da organização (CLAUDE.md "Central de
-- configurações" — Configurações → Organização), usados em contratos
-- (CONTRATADA, lib/contracts/render.ts) e exibição interna. `name` já
-- existente é reaproveitado como nome fantasia (é o que a sidebar já
-- exibe, app/(app)/layout.tsx) — não duplicamos um `trade_name`.
alter table public.organizations
  add column legal_name text,
  add column tax_id text,
  add column address text,
  add column phone text,
  add column email text,
  add column logo_url text;

-- RPC única para edição administrativa — só ADMIN da própria
-- organização, mesmo padrão de segurança de upsert_meta_marketing_integration
-- (SECURITY DEFINER, search_path vazio, validação de role dentro da
-- função, nunca confiando em organization_id vindo do client). Nenhuma
-- policy de UPDATE é criada em organizations: a única forma de alterar
-- esses campos continua sendo esta RPC.
create or replace function public.update_organization_settings(
  p_legal_name text,
  p_tax_id text,
  p_address text,
  p_phone text,
  p_email text,
  p_logo_url text,
  p_timezone text
) returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_profile_active boolean;
  v_profile_role public.user_role;
  v_row public.organizations;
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

  update public.organizations
  set legal_name = p_legal_name,
      tax_id = p_tax_id,
      address = p_address,
      phone = p_phone,
      email = p_email,
      logo_url = p_logo_url,
      timezone = coalesce(p_timezone, timezone)
  where id = v_organization_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.update_organization_settings(text, text, text, text, text, text, text) from public;
revoke execute on function public.update_organization_settings(text, text, text, text, text, text, text) from anon;
revoke execute on function public.update_organization_settings(text, text, text, text, text, text, text) from service_role;
grant execute on function public.update_organization_settings(text, text, text, text, text, text, text) to authenticated;
