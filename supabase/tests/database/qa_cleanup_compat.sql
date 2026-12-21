-- A limpeza controlada de QA (07_qa_cleanup_approved.sql) continua compatível com agendamento nativo e CAPI de formulários.
begin;
select plan(5);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com'), ('00000000-0000-0000-0000-0000000000d1', 'p@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Ana', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo Lead', 1, 5, 'OPEN', true),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Reunião Agendada', 4, 40, 'OPEN', true);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"x1","name":"X","owner_profile_id":"00000000-0000-0000-0000-0000000000a1"}'::jsonb, '[]') $$, 'QARVON_NO_ACCESS', 'não-admin não cria tipo');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"x1","name":"X","owner_profile_id":"00000000-0000-0000-0000-0000000000a1"}'::jsonb, '[]') $$, 'QARVON_INVALID_OWNER', 'responsável de outra organização é recusado');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select slug from public.upsert_booking_type(null, '{"slug":"comercial","name":"Reunião comercial","owner_profile_id":"00000000-0000-0000-0000-0000000000a1","duration_minutes":30,"buffer_before_minutes":0,"buffer_after_minutes":15,"min_notice_hours":1,"max_days_ahead":30,"slot_interval_minutes":30,"daily_limit":2,"timezone":"America/Sao_Paulo","modality":"ONLINE","weekly_hours":{"1":[["09:00","12:00"]]}}'::jsonb, '[{"kind":"BLOCK","on_date":"2030-01-01"}]')), 'comercial', 'admin cria tipo');
select throws_ok($$ select public.upsert_booking_type(null, '{"slug":"comercial","name":"Outro","owner_profile_id":"00000000-0000-0000-0000-0000000000a1","duration_minutes":30,"buffer_before_minutes":0,"buffer_after_minutes":0,"min_notice_hours":1,"max_days_ahead":30,"slot_interval_minutes":30,"timezone":"America/Sao_Paulo","modality":"ONLINE"}'::jsonb, '[]') $$, '23505', 'slug é único');
select is((select count(*)::int from public.booking_type_exceptions), 1, 'exceção gravada');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.booking_types), 0, 'outra organização não lê tipos');
reset role;
create temp table b1 as select public.create_public_booking('comercial', (select (date_trunc('day', (now() at time zone 'America/Sao_Paulo') + interval '4 days') + interval '10 hours') at time zone 'America/Sao_Paulo'), (select (date_trunc('day', (now() at time zone 'America/Sao_Paulo') + interval '4 days') + interval '10 hours 30 minutes') at time zone 'America/Sao_Paulo'), 'idem-qa-1', '{"name":"Maria","email":"maria@teste.com","phone":"(11) 99999-0001"}', null, '{"utm_source":"meta"}', 'mgmt-qa-1') j;
select ok((select count(*) from public.public_bookings) = 1, 'reserva existe antes da limpeza');
insert into public.form_meta_events (organization_id, event_id, milestone, lead_id) select organization_id, 'qa-ev-1', 'IDENTIFIED', lead_id from public.public_bookings;
select ok((select count(*) from public.form_meta_events) = 1, 'marco CAPI existe');
select throws_ok($qa$ do $$
declare
  v_org   uuid    := '00000000-0000-0000-0000-000000000001';          -- <<< PREENCHA: UUID da organização (obrigatório)
  v_apply boolean := false;         -- <<< true só após simulação revisada
  -- <<< PREENCHA com pares (tabela, id) APROVADOS. Ex.: ('clients','...uuid...'), ('leads','...')
  v_roots text[][] := array[array['leads', (select id::text from public.leads limit 1)]];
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
end $$; $qa$, 'SIMULAÇÃO OK', 'simulação percorre FKs de reservas/agenda/CAPI sem abortar');
select ok((select count(*) from public.leads) = 1, 'simulação não apagou nada');
do $$
declare
  v_org   uuid    := '00000000-0000-0000-0000-000000000001';          -- <<< PREENCHA: UUID da organização (obrigatório)
  v_apply boolean := true;         -- <<< true só após simulação revisada
  -- <<< PREENCHA com pares (tabela, id) APROVADOS. Ex.: ('clients','...uuid...'), ('leads','...')
  v_roots text[][] := array[array['leads', (select id::text from public.leads limit 1)]];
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
select ok((select count(*) from public.leads) = 0 and (select count(*) from public.public_bookings) = 0 and (select count(*) from public.form_meta_events) = 0, 'aplicação remove lead, reserva e marco sem violar FKs');
select * from finish();
rollback;
