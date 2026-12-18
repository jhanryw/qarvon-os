-- Reverte a função ao comportamento da 20270107 e remove as colunas (valores já aplicados em contracts.monthly_value NÃO são desfeitos automaticamente).
-- Antes: select number, monthly_delta, applied_at from public.contract_amendments where applied_at is not null;
drop function if exists public.apply_due_contract_amendments_all();
drop function if exists public.apply_due_contract_amendments();
drop function if exists public.apply_one_amendment(uuid);
-- Reaplique a definição de register_contract_amendment de 20270107100000_contract_amendments.sql, depois:
alter table public.contract_amendments drop column if exists monthly_delta, drop column if exists applied_at;
