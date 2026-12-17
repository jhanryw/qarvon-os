-- Catálogo de serviços: preço padrão (referência inicial, nunca altera contratos
-- já criados), tipo de cobrança e descrição. Aditiva e compatível com o código
-- anterior (o app lê service_types com select *; só grava estas colunas quando o
-- usuário edita o catálogo — então publicar o código antes desta migration não
-- quebra nada, apenas a edição de preço falha com mensagem até aplicá-la).
-- Pré-validação (deve retornar 0 linhas):
--   select column_name from information_schema.columns
--   where table_schema='public' and table_name='service_types'
--     and column_name in ('default_price','billing_type','description');
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='service_types'
             and column_name in ('default_price','billing_type','description')) then
    raise exception 'service_types já possui colunas do catálogo; verifique a definição antes de continuar.';
  end if;
end $$;

alter table public.service_types
  add column description text,
  add column default_price numeric(14,2),
  add column billing_type text not null default 'RECURRING';

alter table public.service_types
  add constraint service_types_default_price_nonneg check (default_price is null or default_price >= 0),
  add constraint service_types_billing_type_check check (billing_type in ('RECURRING','ONE_TIME'));

-- Pós-validação:
--   select name, default_price, billing_type from public.service_types;
-- Recuperação: supabase/maintenance/rollback_20270102100000.sql
