#!/usr/bin/env bash
# Postgres local DESCARTÁVEL (nunca produção). Uso: run.sh <arquivo-de-teste.sql>... 
# Recria o banco, aplica TODAS as migrations em ordem e executa os testes (shim pgTAP).
set -u
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH LC_ALL=en_US.UTF-8
H="$(cd "$(dirname "$0")" && pwd)"; ROOT="$H/../../.."; D="${PGHARNESS_DIR:-$(mktemp -d)}"; PORT=54329
[ -d "$D/pg" ] || initdb -D "$D/pg" -U postgres --locale=en_US.UTF-8 >/dev/null 2>&1
pg_ctl -D "$D/pg" -o "-p $PORT -k $D" -l "$D/pg.log" start >/dev/null 2>&1; sleep 2
P() { psql -h "$D" -p $PORT -U postgres -d t -q "$@"; }
psql -h "$D" -p $PORT -U postgres -q -c "drop database if exists t" -c "create database t"
P -f "$H/stub.sql" 2>&1 | grep -v "already exists"; P -f "$H/tap.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do P -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep ERROR | sed "s|^|$(basename $f): |"; done
for t in "$@"; do echo "## $t"; P -f "$t" 2>&1 | grep -E "NOTICE|WARNING|ERROR" | sed 's/psql:[^:]*:[0-9]*: //'; done
pg_ctl -D "$D/pg" stop >/dev/null
