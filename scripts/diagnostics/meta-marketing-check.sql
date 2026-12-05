-- Diagnóstico somente leitura da integração Meta Marketing API.
-- Execute manualmente no SQL Editor do Supabase self-hosted (proprietário
-- apenas — CLAUDE.md §0: o agente nunca acessa o banco de produção
-- diretamente). Nenhuma consulta aqui lê o valor do token, mesmo
-- criptografado, nem altera dados.

-- 1. Tabelas existem?
select table_schema, table_name
from information_schema.tables
where table_name in ('meta_marketing_integrations', 'meta_marketing_secrets')
order by table_name;

-- 2. Assinatura e schema das RPCs (confirma se a versão publicada bate
--    com a migration esperada, incl. search_path atual da função).
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer,
  p.proconfig as config_search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'upsert_meta_marketing_integration',
    'get_meta_marketing_integration_settings',
    'get_meta_marketing_access_token'
  );

-- 3. pgcrypto está instalado em qual schema? (causa raiz suspeita:
--    pgcrypto pré-instalado em `extensions` em vez de `public` faz
--    `public.pgp_sym_encrypt` falhar com 42883 se o search_path da RPC
--    não incluir o schema correto).
select extname, extnamespace::regnamespace as schema
from pg_extension
where extname = 'pgcrypto';

-- 4. pgp_sym_encrypt/pgp_sym_decrypt existem em qual(is) schema(s)?
select n.nspname as schema, p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname in ('pgp_sym_encrypt', 'pgp_sym_decrypt');

-- 5. Permissões de execução das RPCs (confirma que authenticated pode
--    chamar upsert/get_settings, e que só service_role chama get_access_token).
select
  p.proname as function_name,
  r.rolname as grantee,
  has_function_privilege(r.rolname, p.oid, 'EXECUTE') as can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join (values ('authenticated'), ('anon'), ('service_role')) as r(rolname)
where n.nspname = 'public'
  and p.proname in (
    'upsert_meta_marketing_integration',
    'get_meta_marketing_integration_settings',
    'get_meta_marketing_access_token'
  )
order by function_name, grantee;

-- 6. Constraints da tabela de configuração não-sensível (api_version,
--    active) — confirma se há CHECK/enum que rejeitaria 'v27.0'.
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.meta_marketing_integrations'::regclass;

-- 7. RLS habilitado e policies existentes (sem ler linhas de dados).
select relname, relrowsecurity, relforcerowsecurity
from pg_class
where relname in ('meta_marketing_integrations', 'meta_marketing_secrets');

select schemaname, tablename, policyname, cmd, roles
from pg_policies
where tablename in ('meta_marketing_integrations', 'meta_marketing_secrets');

-- 8. Existe configuração de organização já salva? (não lê o token, só o
--    estado não-sensível e se o secret está presente).
select
  i.organization_id,
  i.api_version,
  i.active,
  i.updated_at,
  (s.access_token_encrypted is not null) as has_encrypted_token
from public.meta_marketing_integrations i
left join public.meta_marketing_secrets s using (organization_id);

-- 9. Confirma se a migration 20261207140000 já foi aplicada com sucesso:
--    o corpo das funções (fonte do pg_proc, nunca dados/segredos) deve
--    conter "extensions.pgp_sym_encrypt"/"extensions.pgp_sym_decrypt" —
--    se ainda aparecer "public.pgp_sym_" sem o schema `extensions`, a
--    migration corretiva ainda não foi aplicada (ou falhou antes de
--    recriar essa função específica). search_path continua vazio ('')
--    nas três funções, por design (nenhuma mudança nesse ponto).
select
  p.proname as function_name,
  p.prosrc like '%extensions.pgp_sym_encrypt%' or p.prosrc like '%extensions.pgp_sym_decrypt%' as uses_extensions_schema,
  p.prosrc like '%public.pgp_sym_encrypt%' or p.prosrc like '%public.pgp_sym_decrypt%' as still_uses_public_schema,
  p.proconfig as config_search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('upsert_meta_marketing_integration', 'get_meta_marketing_access_token');
