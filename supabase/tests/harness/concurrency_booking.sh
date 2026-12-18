#!/usr/bin/env bash
# Concorrência real: duas sessões tentam o MESMO horário; a segunda espera o lock e deve falhar (Postgres local descartável).
set -u
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH LC_ALL=en_US.UTF-8
H="$(cd "$(dirname "$0")" && pwd)"; ROOT="$H/../../.."; D=$(mktemp -d); PORT=54331
initdb -D "$D/pg" -U postgres --locale=en_US.UTF-8 >/dev/null 2>&1
pg_ctl -D "$D/pg" -o "-p $PORT -k $D" -l "$D/pg.log" start >/dev/null 2>&1; sleep 2
P() { psql -h "$D" -p $PORT -U postgres -d t -q "$@"; }
psql -h "$D" -p $PORT -U postgres -q -c "create database t"
P -f "$H/stub.sql" 2>&1 | grep -v "already exists"; P -f "$H/tap.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do P -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep ERROR; done
P <<'SQL'
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com');
insert into public.profiles (id, organization_id, name, email, role) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Ana', 'a@x.com', 'ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'P', true, true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values ('20000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-4000-8000-000000000001', 'Novo Lead', 1, 5, 'OPEN', true);
insert into public.booking_types (organization_id, slug, name, owner_profile_id) values ('00000000-0000-0000-0000-000000000001', 'comercial', 'C', '00000000-0000-0000-0000-0000000000a1');
SQL
S="date_trunc('hour', now() + interval '3 days')"
CALL() { echo "select public.create_public_booking('comercial', $S, $S + interval '30 minutes', '$1', '{\"name\":\"N\",\"email\":\"$1@x.com\"}', null, '{}', 'm-$1');"; }
( { echo "begin;"; CALL idem-aaaa-0001; echo "select pg_sleep(2);"; echo "commit;"; } | P > "$D/a.out" 2>&1 ) &
sleep 0.7
( CALL idem-bbbb-0002 | P > "$D/b.out" 2>&1 ) &
wait
echo "A:"; grep -c "booking_id" "$D/a.out"; echo "B:"; cat "$D/b.out" | head -3
echo "reservas confirmadas no mesmo horário:"; P -t -c "select count(*) from public.appointments where status='CONFIRMED'"
pg_ctl -D "$D/pg" stop >/dev/null
