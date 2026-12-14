-- Reverte 20261214100200 e 20261214100100. O valor de enum 'PRODUCTION'
-- (20261214100000) não pode ser removido: mude antes o papel de quem o usa.
begin;
drop trigger if exists skip_duplicate_renewal_charge on public.receivables;
drop function if exists public.skip_duplicate_renewal_charge();
do $$
declare r record;
begin
  for r in select tablename, policyname from pg_policies
            where schemaname = 'public' and policyname in ('role_admin_only','role_commercial_only') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
  for r in select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where t.tgname = 'enforce_role_write' and not t.tgisinternal loop
    execute format('drop trigger enforce_role_write on public.%I', r.relname);
  end loop;
end $$;
drop function if exists public.enforce_role_write();
drop function if exists public.list_contract_summaries(uuid);
drop function if exists public.has_executive_access();
drop table if exists public.executive_access; -- apaga as concessões executivas
drop function if exists public.current_profile_role();
commit;
