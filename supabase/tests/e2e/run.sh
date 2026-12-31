#!/usr/bin/env bash
# E2E LOCAL em banco descartável (nunca produção). Requisitos: postgresql@17, postgrest, node, Chromium do Playwright
# (npx playwright install chromium). Docker/GoTrue NÃO são necessários: o proxy.js stuba só /auth/v1/user.
# Uso: bash supabase/tests/e2e/run.sh        (E2E_DIR opcional: pasta de trabalho; padrão = temporária)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../.."
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH LC_ALL=en_US.UTF-8
W="${E2E_DIR:-$(mktemp -d)}"; mkdir -p "$W"
export E2E_DIR="$W" E2E_PG_PORT=54330 E2E_PGRST_PORT=54340 E2E_PROXY_PORT=54341 E2E_APP_PORT=3100
export E2E_JWT_SECRET="e2e-local-secret-e2e-local-secret-123456"
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; pg_ctl -D "$W/pg" stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
PSQL() { psql -h "$W" -p $E2E_PG_PORT -U postgres -d e2e -q -v ON_ERROR_STOP=1 "$@"; }

echo "# banco descartável + migrations"
rm -rf "$W/pg"; initdb -D "$W/pg" -U postgres --locale=en_US.UTF-8 >/dev/null 2>&1
pg_ctl -D "$W/pg" -o "-p $E2E_PG_PORT -k $W" -l "$W/pg.log" start >/dev/null 2>&1; sleep 2
psql -h "$W" -p $E2E_PG_PORT -U postgres -q -c "create database e2e"
psql -h "$W" -p $E2E_PG_PORT -U postgres -d e2e -q -f "$ROOT/supabase/tests/harness/stub.sql" 2>&1 | grep -v "already exists" || true
# O Supabase hospeda o pgcrypto no schema extensions; o stub o instala em public — espelha as funções usadas pelas migrations.
PSQL -c "create or replace function extensions.pgp_sym_encrypt(text,text) returns bytea language sql as \$\$ select public.pgp_sym_encrypt(\$1,\$2) \$\$; create or replace function extensions.pgp_sym_decrypt(bytea,text) returns text language sql as \$\$ select public.pgp_sym_decrypt(\$1,\$2) \$\$;" >/dev/null
# PostgREST (v10+) publica os claims em request.jwt.claims (JSON); o stub do harness lê o GUC legado — compatibiliza só aqui.
PSQL -c "create or replace function auth.uid() returns uuid language sql stable as \$\$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true),''), nullif(current_setting('request.jwt.claims', true)::json->>'sub',''))::uuid \$\$;"
for f in "$ROOT"/supabase/migrations/*.sql; do PSQL -f "$f" 2>&1 | grep ERROR | sed "s|^|$(basename "$f"): |" || true; done
PSQL -c "create role authenticator login noinherit password 'x'; grant anon, authenticated, service_role to authenticator; grant usage on schema auth to service_role;"

echo "# chaves, seed"
node "$HERE/seed.js" "$W" > "$W/seed.sql"
PSQL -f "$W/seed.sql" >/dev/null
SK=$(node -p "require('$W/keys.json').service"); AK=$(node -p "require('$W/keys.json').anon")

echo "# PostgREST + proxy"
cat > "$W/pgrst.conf" <<CONF
db-uri = "postgres://authenticator:x@127.0.0.1:$E2E_PG_PORT/e2e"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$E2E_JWT_SECRET"
server-port = $E2E_PGRST_PORT
CONF
postgrest "$W/pgrst.conf" > "$W/pgrst.log" 2>&1 & PIDS+=($!)
node "$HERE/proxy.js" > "$W/proxy.log" 2>&1 & PIDS+=($!)
sleep 3

cd "$ROOT"
# Qarvon Connect: motor completo contra Postgres/PostgREST descartáveis; só a Graph API é simulada.
if [ "${E2E_ONLY:-}" = connect ]; then
E2E_PROXY_URL=http://127.0.0.1:$E2E_PROXY_PORT E2E_SERVICE_KEY=$SK E2E_USER_KEY=$(node -p "require('$W/keys.json').user") npx vitest run lib/connect 2>&1 | tail -150
exit "${PIPESTATUS[0]}"
fi

if [ "${E2E_ONLY:-}" = sync ]; then
[ -n "${E2E_SCRIPTS:-}" ] || true
E2E_PROXY_URL=http://127.0.0.1:$E2E_PROXY_PORT E2E_SERVICE_KEY=$SK E2E_ANON_KEY=$AK E2E_USER_KEY=$(node -p "require('$W/keys.json').user") npx vitest run lib/meta-marketing/sync-flow.integration.test.ts lib/ad-budget/budget-performance.integration.test.ts lib/finance/business-scenario.integration.test.ts lib/scheduling/booking-types.integration.test.ts lib/notifications/push.integration.test.ts 2>&1 | tail -120
exit 0
fi

E2E_GRAPH_PORT=${E2E_GRAPH_PORT:-3199}
node "$HERE/fake-graph.js" $E2E_GRAPH_PORT > "$W/graph.log" 2>&1 & PIDS+=($!)
echo "# app (next build + start) — TODAS as variáveis externas fixadas; nada de produção/Google/Meta/e-mail"
cd "$ROOT"
APPENV=(NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:$E2E_PROXY_PORT SUPABASE_INTERNAL_URL=http://127.0.0.1:$E2E_PROXY_PORT
  NEXT_PUBLIC_SUPABASE_ANON_KEY=$AK SUPABASE_SERVICE_ROLE_KEY=$SK FORMS_META_EVENTS_ENABLED=true META_STUB_URL=http://127.0.0.1:$E2E_GRAPH_PORT PUBLIC_FORMS_HOST=localhost
  PUBLIC_BOOKING_BASE_URL=http://localhost:$E2E_APP_PORT APP_BASE_URL=http://127.0.0.1:$E2E_APP_PORT GOOGLE_OAUTH_CLIENT_ID= GOOGLE_OAUTH_CLIENT_SECRET=
  GOOGLE_OAUTH_REDIRECT_URI= GOOGLE_TOKEN_ENCRYPTION_KEY= RESEND_API_KEY= META_TOKEN_ENCRYPTION_KEY=e2e-test-key-not-a-secret META_GRAPH_API_BASE=http://127.0.0.1:$E2E_GRAPH_PORT INTEGRATION_TOKEN_PEPPER=e2e
  FINANCIAL_JOBS_SECRET=e2e META_MARKETING_SYNC_SECRET=e2e PRODUCTION_JOBS_SECRET=e2e SANTTORINI_JOBS_SECRET=e2e NEXT_PUBLIC_CALCOM_URL=
  PUBLIC_CALCULATOR_HOST=calc.invalid BACKGROUND_WORKER=off
  CONNECT_META_APP_ID=1000000000000001 CONNECT_META_APP_SECRET=e2e-app-secret CONNECT_ES_CONFIG_ID=1000000000000002 CONNECT_WEBHOOK_VERIFY_TOKEN=e2e-verify
  CONNECT_ENCRYPTION_KEY=e2e-connect-key-not-a-secret-0123456789 CONNECT_JOBS_SECRET=e2e CONNECT_SENDING_ENABLED=true)
env "${APPENV[@]}" npx next build > "$W/build.log" 2>&1
cp "$HERE/meta-stub.js" "$W/meta-stub.js" # NODE_OPTIONS não aceita caminho com espaço
env "${APPENV[@]}" NODE_OPTIONS="--require $W/meta-stub.js" npx next start -p $E2E_APP_PORT > "$W/next.log" 2>&1 & PIDS+=($!)
for i in $(seq 1 40); do curl -s -o /dev/null "http://localhost:$E2E_APP_PORT/f/e2e-form" && break; sleep 1; done

echo "# Playwright"
[ -d "$W/node_modules/playwright-core" ] || npm i --prefix "$W" playwright-core >/dev/null 2>&1
export NODE_PATH="$W/node_modules"
# E2E_SCRIPTS="a b" roda só esses cenários (nomes sem .e2e.js); vazio = todos
want() { [ -z "${E2E_SCRIPTS:-}" ] || [[ " $E2E_SCRIPTS " == *" $1 "* ]]; }
want public-flow && node "$HERE/public-flow.e2e.js"
PSQL -c "truncate public.public_bookings, public.appointments, public.form_sessions, public.leads cascade" 2>/dev/null || true
want admin-flow && node "$HERE/admin-flow.e2e.js"
want agenda-types && node "$HERE/agenda-types.e2e.js"
want forms-full && node "$HERE/forms-full.e2e.js"
want forms-homolog && node "$HERE/forms-homolog.e2e.js"
want setup-registers && node "$HERE/setup-registers.e2e.js"
want failure-handling && node "$HERE/failure-handling.e2e.js"
want core-flows && node "$HERE/core-flows.e2e.js"
want contracts && node "$HERE/contracts.e2e.js"
want calculator && node "$HERE/calculator.e2e.js"
want agenda-production && node "$HERE/agenda-production.e2e.js"
want traffic && node "$HERE/traffic.e2e.js"
want dashboards && node "$HERE/dashboards.e2e.js"
want deletion-entities && node "$HERE/deletion-entities.e2e.js"
want deletion && node "$HERE/deletion.e2e.js"
want booking-redesign && node "$HERE/booking-redesign.e2e.js"
want lead-deeplink && node "$HERE/lead-deeplink.e2e.js"
want commercial && node "$HERE/commercial.e2e.js"
want notifications && node "$HERE/notifications.e2e.js"
want connect && node "$HERE/connect.e2e.js"
want sync-crash && env "${APPENV[@]}" BACKGROUND_WORKER=on META_STUB_URL=http://127.0.0.1:$E2E_GRAPH_PORT node "$HERE/sync-crash.e2e.js"
[[ " ${E2E_SCRIPTS:-} " == *" standalone-worker "* ]] && env "${APPENV[@]}" node "$HERE/standalone-worker.e2e.js"
want smoke-pages && E2E_ROUTES="$(cd "$ROOT" && find "app/(app)" -name page.tsx | grep -v "\[" | sed 's|app/(app)||; s|/page.tsx||' | sort | paste -sd, -)" node "$HERE/smoke-pages.e2e.js"
cd "$ROOT" && git checkout AGENTS.md 2>/dev/null || true   # o next dev reescreve AGENTS.md

# Testes de integração (vitest) por último: gravam dados financeiros na mesma organização e alterariam os indicadores conferidos acima.
if [ -z "${E2E_SCRIPTS:-}" ]; then
PSQL -c "truncate public.clients, public.financial_accounts, public.financial_categories, public.public_bookings, public.appointments, public.form_sessions, public.leads cascade" >/dev/null # o cenário financeiro parte de organização sem lançamentos
echo "# fluxo de sincronização Meta e integração (código real do OS × PostgREST/Postgres descartáveis; só a API da Meta é simulada)"
cd "$ROOT"
E2E_PROXY_URL=http://127.0.0.1:$E2E_PROXY_PORT E2E_SERVICE_KEY=$SK E2E_ANON_KEY=$AK E2E_USER_KEY=$(node -p "require('$W/keys.json').user") npx vitest run lib/meta-marketing/sync-flow.integration.test.ts lib/ad-budget/budget-performance.integration.test.ts lib/finance/business-scenario.integration.test.ts lib/scheduling/booking-types.integration.test.ts lib/notifications/push.integration.test.ts 2>&1 | tail -120
fi
