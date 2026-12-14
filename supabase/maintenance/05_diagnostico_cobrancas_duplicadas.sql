-- SOMENTE LEITURA. Mensalidades não canceladas do mesmo cliente na mesma
-- competência, classificadas. Nada é alterado.
with recursive chain as (
  select id, id as root, organization_id from public.contracts where renewed_from_contract_id is null
  union
  select c.id, chain.root, c.organization_id from public.contracts c
    join chain on c.renewed_from_contract_id = chain.id and c.organization_id = chain.organization_id
), monthly as (
  select r.id, r.organization_id, r.client_id, r.contract_id, r.competence_date, r.amount, r.status,
         coalesce(chain.root, r.contract_id) as root
    from public.receivables r
    left join chain on chain.id = r.contract_id
   where r.contract_id is not null and r.status <> 'CANCELLED'
     and r.description = 'Mensalidade contratual'
), grouped as (
  select organization_id, client_id, competence_date,
         count(*) as cobrancas,
         count(distinct root) as cadeias,
         count(distinct amount) as valores_distintos,
         sum(amount) as total,
         array_agg(id order by id) as recebiveis,
         array_agg(contract_id order by id) as contratos,
         array_agg(status::text order by id) as status
    from monthly
   group by organization_id, client_id, competence_date
  having count(*) > 1
)
select case
         when cadeias < cobrancas then 'DUPLICIDADE_DE_RENOVACAO'
         when valores_distintos < cobrancas then 'REVISAR: contratos sem vínculo com mesmo valor'
         else 'PROVAVELMENTE_LEGITIMA: contratos distintos'
       end as classificacao,
       grouped.*
  from grouped
 order by 1, competence_date desc;
