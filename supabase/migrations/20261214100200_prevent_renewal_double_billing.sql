-- B22 — no máximo uma mensalidade ativa por cadeia de renovação e
-- competência. Só afeta novas inserções; não altera recebíveis existentes.
create or replace function public.skip_duplicate_renewal_charge()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_root uuid; v_exists boolean;
begin
  if new.contract_id is null or new.description <> 'Mensalidade contratual' then
    return new;
  end if;

  with recursive up as (
    select id, renewed_from_contract_id from public.contracts
     where id = new.contract_id and organization_id = new.organization_id
    union
    select c.id, c.renewed_from_contract_id from public.contracts c
      join up on c.id = up.renewed_from_contract_id
     where c.organization_id = new.organization_id
  )
  select id into v_root from up where renewed_from_contract_id is null limit 1;

  -- serializa gerações concorrentes da mesma cadeia
  perform pg_advisory_xact_lock(hashtextextended(coalesce(v_root, new.contract_id)::text, 0));

  with recursive chain as (
    select coalesce(v_root, new.contract_id) as id
    union
    select c.id from public.contracts c join chain on c.renewed_from_contract_id = chain.id
     where c.organization_id = new.organization_id
  )
  select exists (
    select 1 from public.receivables r
     where r.organization_id = new.organization_id
       and r.contract_id in (select id from chain)
       and r.competence_date = new.competence_date
       and r.description = new.description
       and r.status <> 'CANCELLED'
  ) into v_exists;

  if v_exists then return null; end if;
  return new;
end $$;

create trigger skip_duplicate_renewal_charge
  before insert on public.receivables
  for each row execute function public.skip_duplicate_renewal_charge();
