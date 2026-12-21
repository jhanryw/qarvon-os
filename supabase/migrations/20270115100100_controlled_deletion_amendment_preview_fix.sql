-- Correção incremental de 20270115100000_controlled_deletion.sql: a prévia de exclusão de aditivo NÃO aplicado
-- falhava porque somava contract_amendments.new_value (jsonb) como valor monetário; passa a usar monthly_delta (numeric).
-- Altera somente _del_pv_amendment(uuid, uuid). CREATE OR REPLACE preserva owner e permissões (execução negada a
-- public/anon/authenticated); search_path vazio e SECURITY DEFINER repetidos abaixo. Não cria nem altera tabelas ou políticas.
-- Idempotente: pode ser executada mais de uma vez, e em bancos que já aplicaram a versão corrigida de 20270115100000.
create or replace function public._del_pv_amendment(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.contract_amendments;
begin
  select * into a from public.contract_amendments where id = p_id and organization_id = p_org;
  if a.id is null then return null; end if;
  if a.applied_at is not null then
    return jsonb_build_object('name', 'Aditivo ' || a.number, 'blocked', 'Este aditivo já foi aplicado e alterou o valor do contrato. Para revertê-lo, registre um novo aditivo com o valor anterior (preserva o histórico contratual).',
      'delete', '[]'::jsonb, 'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
  end if;
  return jsonb_build_object('name', 'Aditivo ' || a.number, 'delete', public._del_list(array[public._del_item('amendment', 'O aditivo (ainda não aplicado; variação mensal)', 1, a.monthly_delta)]),
    'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
end $$;

-- Confirmação (deve retornar 1 linha: usa_monthly_delta = true, definer = true, search_path vazio, sem new_value):
-- select p.proname, position('monthly_delta' in p.prosrc) > 0 as usa_monthly_delta, position('a.new_value' in p.prosrc) = 0 as sem_new_value,
--        p.prosecdef as definer, p.proconfig as cfg,
--        has_function_privilege('authenticated', p.oid, 'execute') as authenticated_executa
--   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_del_pv_amendment';
