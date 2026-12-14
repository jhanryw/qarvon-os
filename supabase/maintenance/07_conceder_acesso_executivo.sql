-- Concede acesso ao Cockpit. Idempotente: pode ser executado mais de uma vez.
-- Troque os e-mails abaixo pelos dos sócios. Só entra perfil ativo, ADMIN.
begin;
do $$
declare
  v_emails text[] := array['socio1@exemplo.com', 'socio2@exemplo.com'];
  v_found int;
begin
  select count(*) into v_found from public.profiles
   where lower(email) = any (select lower(e) from unnest(v_emails) e) and active and role = 'ADMIN';
  -- e-mail errado, repetido em outra organização ou não ADMIN: nada é gravado
  if v_found <> cardinality(v_emails) then
    raise exception 'Esperados % perfis ADMIN ativos, encontrados %. Nada foi concedido.', cardinality(v_emails), v_found;
  end if;
  insert into public.executive_access (profile_id, organization_id)
  select id, organization_id from public.profiles
   where lower(email) = any (select lower(e) from unnest(v_emails) e) and active and role = 'ADMIN'
  on conflict do nothing;
end $$;
commit;

-- Conferência: deve listar somente os sócios.
select p.name, p.email, p.role, p.active from public.executive_access e
  join public.profiles p on p.id = e.profile_id order by p.name;

-- Revogar:
-- delete from public.executive_access e using public.profiles p
--  where p.id = e.profile_id and lower(p.email) = lower('<e-mail>');
