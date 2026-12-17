-- PRÉVIA DE LIMPEZA DE DADOS DE QA — SOMENTE LEITURA (SELECT). Não apaga nada.
-- Rode CADA bloco (A, B, C, D) separadamente no SQL Editor e envie os resultados.
-- Classificação por nome é só INDÍCIO: a decisão final é sua, por ID, no script 07.

-- ===== A) Clientes candidatos + dependências diretas (via catálogo de FKs) =====
with cand as (
  select c.id, c.organization_id, c.trade_name, c.status, c.is_internal, c.created_at,
         case when c.trade_name ~* '(^|[^a-z])qa[ _-]*(test|teste)' then 'INDÍCIO FORTE (nome de QA)'
              when c.trade_name ~* '(teste|test|demo|fake|exemplo)' then 'ORIGEM INCERTA (nome genérico)'
         end as classificacao
  from public.clients c
  where c.trade_name ~* '(qa[ _-]*(test|teste)|teste|test|demo|fake|exemplo)'
), fks as (
  select conrelid::regclass::text as tbl,
         (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[array_position(confkey, (select attnum from pg_attribute where attrelid='public.clients'::regclass and attname='id'))]) as col
  from pg_constraint
  where confrelid = 'public.clients'::regclass and contype = 'f'
)
select cand.id, cand.trade_name, cand.status, cand.is_internal, cand.created_at, cand.classificacao,
       f.tbl as tabela_dependente,
       (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s where %I = %L', f.tbl, f.col, cand.id), false, true, '')))[1]::text::int as linhas
from cand cross join fks f
where f.col is not null
  and (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s where %I = %L', f.tbl, f.col, cand.id), false, true, '')))[1]::text::int > 0
order by cand.trade_name, f.tbl;

-- ===== B) Varredura textual de marcadores de QA em TODAS as tabelas públicas =====
-- (nome/e-mail/telefone/observações contendo "QA Test(e)"). Mostra tabela e quantidade.
select t.table_name as tabela,
       (xpath('/row/n/text()', query_to_xml(format($q$select count(*) as n from public.%I x where to_jsonb(x)::text ~* 'qa[ _-]*(test|teste)'$q$, t.table_name), false, true, '')))[1]::text::int as linhas_com_marcador
from information_schema.tables t
where t.table_schema='public' and t.table_type='BASE TABLE'
  and (xpath('/row/n/text()', query_to_xml(format($q$select count(*) as n from public.%I x where to_jsonb(x)::text ~* 'qa[ _-]*(test|teste)'$q$, t.table_name), false, true, '')))[1]::text::int > 0
order by 2 desc;

-- ===== C) Contexto financeiro (valores) para você decidir o que é real =====
select 'receivables' as tabela, r.id, c.trade_name as cliente, r.status::text, r.created_at, to_jsonb(r) - 'organization_id' as linha
from public.receivables r left join public.clients c on c.id = r.client_id
order by r.created_at desc limit 200;
-- (repita para payables trocando o nome da tabela)

-- ===== D) Contas financeiras e saldos iniciais cadastrados =====
select id, to_jsonb(a) as conta from public.financial_accounts a order by created_at;
