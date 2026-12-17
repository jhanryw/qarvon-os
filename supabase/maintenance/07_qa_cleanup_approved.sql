-- LIMPEZA CONTROLADA DE DADOS DE QA — DESTRUTIVA. NÃO EXECUTE sem:
--   1) backup do banco feito e confirmado;
--   2) ter rodado 06_qa_cleanup_preview.sql e revisado cada ID;
--   3) preencher a lista APPROVED abaixo SOMENTE com IDs aprovados por você.
-- Modo padrão: SIMULAÇÃO (v_apply := false). Faz todas as exclusões dentro da
-- transação e a desfaz no fim, mostrando no erro "SIMULAÇÃO OK" o que seria apagado.
-- Só com v_apply := true o COMMIT acontece.
-- Garantias: segue as FKs reais (do mais dependente ao menos); aborta se tocar em
-- tabela protegida (contas de anúncio, integrações, usuários, organização, formulários);
-- não desativa constraints nem RLS; não usa TRUNCATE nem CASCADE; só atinge as linhas
-- ligadas por FK às raízes aprovadas. Triggers de imutabilidade/auditoria, se existirem,
-- abortam a transação inteira (nada é apagado).
-- Limitação: FKs com ON DELETE CASCADE/SET NULL são tratadas pelo próprio Postgres e não
-- entram na contagem; self-referências e FKs para coluna diferente de "id" abortam.
do $$
declare
  v_org   uuid    := null;          -- <<< PREENCHA: UUID da organização (obrigatório)
  v_apply boolean := false;         -- <<< true só após simulação revisada
  -- <<< PREENCHA com pares (tabela, id) APROVADOS. Ex.: ('clients','...uuid...'), ('leads','...')
  v_roots text[][] := array[]::text[][];
  v_protected text[] := array['organizations','profiles','ad_accounts','meta_integrations','meta_marketing_integrations',
    'meta_marketing_secrets','meta_integration_secrets','google_calendar_connections','google_calendar_secrets',
    'integration_credentials','public_forms','public_form_versions','executive_access'];
  v_log jsonb := '{}'::jsonb;
  i int;
begin
  if v_org is null or coalesce(array_length(v_roots,1),0) = 0 then
    raise exception 'Preencha v_org e v_roots antes de executar.';
  end if;

  create temp table _purge_log(tbl text, n bigint) on commit drop;

  create or replace function pg_temp.purge(p_tbl regclass, p_ids uuid[], p_prot text[]) returns void
  language plpgsql as $f$
  declare f record; child_ids uuid[]; n bigint; tname text := p_tbl::text;
  begin
    if p_ids is null or array_length(p_ids,1) is null then return; end if;
    if replace(tname,'public.','') = any(p_prot) then
      raise exception 'ABORTADO: dependência em tabela protegida % — revise manualmente.', tname;
    end if;
    for f in
      select c.conrelid::regclass as child, c.confdeltype, c.conkey, c.confkey, c.conrelid
      from pg_constraint c where c.confrelid = p_tbl and c.contype='f' and c.conrelid <> p_tbl
    loop
      if f.confdeltype in ('c','n','d') then continue; end if;       -- tratado pelo Postgres
      declare pidx int; ccol text; pcol text;
      begin
        pidx := array_position(f.confkey, (select attnum from pg_attribute where attrelid=p_tbl and attname='id'));
        if pidx is null then raise exception 'ABORTADO: FK de % para % não usa a coluna id.', f.child, p_tbl; end if;
        ccol := (select attname from pg_attribute where attrelid=f.conrelid and attnum=f.conkey[pidx]);
        if exists (select 1 from pg_attribute where attrelid=f.conrelid and attname='id' and not attisdropped) then
          execute format('select coalesce(array_agg(id),''{}'') from %s where %I = any($1)', f.child, ccol) into child_ids using p_ids;
          perform pg_temp.purge(f.child, child_ids, p_prot);
        else
          if exists (select 1 from pg_constraint where confrelid=f.conrelid and contype='f') then
            raise exception 'ABORTADO: % sem coluna id mas referenciada por outras tabelas.', f.child;
          end if;
          execute format('delete from %s where %I = any($1)', f.child, ccol) using p_ids;
          get diagnostics n = row_count; insert into _purge_log values (f.child::text, n);
        end if;
      end;
    end loop;
    execute format('delete from %s where id = any($1)', p_tbl) using p_ids;
    get diagnostics n = row_count; insert into _purge_log values (tname, n);
  end $f$;

  for i in 1..array_length(v_roots,1) loop
    -- confere organização da raiz antes de apagar
    if (select count(*) from (select 1) s where exists (
         select 1 from information_schema.columns where table_schema='public' and table_name=v_roots[i][1] and column_name='organization_id')) = 1 then
      perform 1;
      declare ok int;
      begin
        execute format('select count(*) from public.%I where id = $1 and organization_id = $2', v_roots[i][1]) into ok using v_roots[i][2]::uuid, v_org;
        if ok <> 1 then raise exception 'ABORTADO: raiz %/% não existe nesta organização.', v_roots[i][1], v_roots[i][2]; end if;
      end;
    end if;
    perform pg_temp.purge(('public.'||quote_ident(v_roots[i][1]))::regclass, array[v_roots[i][2]::uuid], v_protected);
  end loop;

  if not v_apply then
    raise exception 'SIMULAÇÃO OK (nada foi apagado). Seria removido: %',
      (select string_agg(tbl||'='||s, ', ' order by tbl) from (select tbl, sum(n) s from _purge_log group by tbl) x);
  end if;
  raise notice 'Aplicado: %', (select string_agg(tbl||'='||n, ', ') from _purge_log);
end $$;
-- Pós-validação: rode 08_post_migration_validation / confira MRR, caixa e clientes no app.
-- Recuperação: restaurar o backup (a operação é irreversível sem ele).
