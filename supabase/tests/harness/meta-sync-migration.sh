#!/usr/bin/env bash
# Postgres local DESCARTÁVEL (nunca produção). Testa a 20270116100000 nos cenários de divergência de sync_log.
# Uso: bash supabase/tests/harness/meta-sync-migration.sh
set -u
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH LC_ALL=en_US.UTF-8
H="$(cd "$(dirname "$0")" && pwd)"; ROOT="$H/../../.."; D="$(mktemp -d)"; PORT=54347; FAILED=0
MIG="$ROOT/supabase/migrations/20270116100000_meta_sync_resumable.sql"
DIAG="$ROOT/supabase/maintenance/16_diagnostico_migrations_20270116.sql"
initdb -D "$D/pg" -U postgres --locale=en_US.UTF-8 >/dev/null 2>&1
pg_ctl -D "$D/pg" -o "-p $PORT -k $D" -l "$D/pg.log" start >/dev/null 2>&1; sleep 2
ADM_OK=$(psql -h "$D" -p $PORT -U postgres -Atc "select 1" 2>/dev/null); [ "$ADM_OK" = 1 ] || { echo "Postgres descartável não subiu:"; tail -5 "$D/pg.log"; exit 1; }
trap 'pg_ctl -D "$D/pg" stop >/dev/null' EXIT
ADM() { PGOPTIONS='-c client_min_messages=warning' psql -h "$D" -p $PORT -U postgres -q "$@"; }
P() { ADM -d "$DB" "$@"; }
V() { P -Atc "$1"; }
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (esperado [$3], obtido [$2])"; FAILED=1; fi; }
# base = tudo que vem ANTES da 100000
ADM -c "create database base"; DB=base; P -f "$H/stub.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do [[ "$f" < "$MIG" ]] && P -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
P -v ON_ERROR_STOP=1 -c "insert into public.clients (id, organization_id, trade_name) values ('70000000-0000-4000-8000-000000000001',(select id from public.organizations limit 1),'C')" \
  -c "insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) select ('71000000-0000-4000-8000-00000000000'||n)::uuid, (select id from public.organizations limit 1),'70000000-0000-4000-8000-000000000001','act_'||n,'Conta '||n,'BRL','America/Sao_Paulo','ACTIVE' from generate_series(1,2) n"
fresh() { DB=$1; ADM -c "drop database if exists $1" -c "create database $1 template base"; }
apply() { P -v ON_ERROR_STOP=1 -f "$MIG" 2>&1; }
shape() { V "select string_agg(x, E'\n' order by x) from (
  select 'col '||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') as x from information_schema.columns where table_schema='public' and table_name='sync_log'
  union all select 'con '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where conrelid='public.sync_log'::regclass
  union all select 'idx '||indexdef from pg_indexes where schemaname='public' and tablename='sync_log'
  union all select 'pol '||policyname||' '||cmd||' '||coalesce(qual,'') from pg_policies where tablename='sync_log'
  union all select 'rls '||relrowsecurity::text from pg_class where oid='public.sync_log'::regclass) s"; }
partial() { V "select (select count(*) from information_schema.columns where table_schema='public' and column_name in ('synced_since','lease_token'))||'/'||(select count(*) from pg_proc where proname like 'meta\_sync%')"; }
ins() { echo "insert into public.sync_log (organization_id, ad_account_id, status, started_at, finished_at, error) values ((select id from public.organizations limit 1),'71000000-0000-4000-8000-00000000000$1','$2', now() - interval '$3', $4, $5)"; }

echo "## histórico existente: aplica, preserva e reaplica"
fresh normal
for sql in "$(ins 1 SUCCESS '2 days' 'now()' null)" "$(ins 1 FAILED '1 day' 'now()' "'erro antigo'")" "$(ins 1 RUNNING '2 hours' null null)" "$(ins 2 RUNNING '1 minute' null null)"; do P -v ON_ERROR_STOP=1 -c "$sql"; done
before=$(V "select string_agg(id||started_at::text, ',' order by id) from public.sync_log")
apply >/dev/null; check "1ª aplicação" "$?" 0
check "nenhuma linha perdida ou recriada" "$(V "select string_agg(id||started_at::text, ',' order by id) from public.sync_log")" "$before"
check "só a RUNNING abandonada foi encerrada" "$(V "select string_agg(status, ',' order by started_at) from public.sync_log")" "SUCCESS,FAILED,FAILED,RUNNING"
check "erro antigo preservado" "$(V "select count(*) from public.sync_log where error='erro antigo'")" 1
P -v ON_ERROR_STOP=1 -c "update public.sync_log set started_at = now() - interval '3 hours', state='{}' where status='RUNNING'"
apply >/dev/null; check "2ª aplicação (reaplicável)" "$?" 0
check "execução longa em andamento não é encerrada na reaplicação" "$(V "select count(*) from public.sync_log where status='RUNNING'")" 1
reference=$(shape)

echo "## versão publicada contra o banco já migrado (mesmos comandos do código atual)"
P -v ON_ERROR_STOP=1 -c "$(ins 1 RUNNING '0' null null)"; check "inicia sincronização" "$?" 0
P -v ON_ERROR_STOP=1 -c "$(ins 1 RUNNING '0' null null)" 2>/dev/null; check "segunda simultânea continua bloqueada" "$([ $? -ne 0 ] && echo bloqueada)" bloqueada
P -v ON_ERROR_STOP=1 -c "update public.sync_log set chunks_total=3, chunks_completed=1 where status='RUNNING'" -c "update public.sync_log set status='SUCCESS', finished_at=now() where status='RUNNING'"; check "progresso e conclusão" "$?" 0

echo "## divergência: sync_log ausente"
fresh missing; P -c "drop table public.sync_log"
check "diagnóstico roda sem a tabela e a aponta como ausente" "$(P -At -f "$DIAG" | grep -c '^1 banco|linhas em sync_log|TABELA AUSENTE|')" 1
out=$(apply); check "aborta" "$([[ $out == *"não existe neste banco"* ]] && echo sim)" sim
check "nada criado" "$(V "select to_regclass('public.sync_log') is null")$(partial)" "t0/0"
P -f "$MIG" >/dev/null 2>&1   # sem ON_ERROR_STOP (psql segue após o erro)
check "mesmo sem parar no erro, nada parcial" "$(V "select to_regclass('public.sync_log') is null")$(partial)" "t0/0"
P -v ON_ERROR_STOP=1 -c "set qarvon.criar_sync_log = 'sim'" -f "$MIG" >/dev/null; check "com confirmação explícita, cria" "$?" 0
check "estrutura idêntica à do caminho normal" "$(shape)" "$reference"
check "membro autenticado não grava" "$(P -c "set role authenticated" -c "$(ins 1 RUNNING 0 null null)" 2>&1 | grep -c 'row-level security\|permission denied')" 1
apply >/dev/null; check "reaplica sem a confirmação" "$?" 0

echo "## divergência: histórico com outro nome ou em outro esquema"
for move in "alter table public.sync_log rename to sync_logs" "create schema antigo; alter table public.sync_log set schema antigo"; do
  fresh renamed; P -c "$move"
  out=$(P -v ON_ERROR_STOP=1 -c "set qarvon.criar_sync_log = 'sim'" -f "$MIG" 2>&1)
  check "aborta mesmo com confirmação: $move" "$([[ $out == *"há histórico em:"* ]] && echo sim)$(V "select to_regclass('public.sync_log') is null")" simt
done

echo "## outro banco e migration de progresso faltando"
ADM -c "drop database if exists vazio" -c "create database vazio"; DB=vazio
out=$(apply); check "banco sem o OS: aborta com orientação" "$([[ $out == *"não parece ser o banco"* ]] && echo sim)" sim
fresh noprog; P -c "alter table public.sync_log drop column chunks_total, drop column chunks_completed"
apply >/dev/null; check "completa as colunas de progresso" "$?$(V "select count(*) from information_schema.columns where table_name='sync_log' and column_name like 'chunks%'")" 02

fresh final; apply >/dev/null
for f in "$ROOT"/supabase/migrations/20270116100[123]*.sql; do P -v ON_ERROR_STOP=1 -f "$f" >/dev/null || FAILED=1; done
check "as outras três aplicam em seguida e o diagnóstico confirma" "$(P -At -f "$DIAG" | grep '^4 aplicado' | grep -v solta | grep -c '|SIM|')" 7
exit $FAILED
