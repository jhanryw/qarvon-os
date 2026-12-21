# E2E local (banco descartável + Playwright)

`bash supabase/tests/e2e/run.sh` (opcional `E2E_DIR=<pasta>`; `E2E_CHROME=<executável>` se o Chromium do Playwright não for achado).
Requisitos: `postgresql@17`, `postgrest`, `node`, Chromium do Playwright. **Sem Docker e sem GoTrue**: `proxy.js` encaminha `/rest/v1`
ao PostgREST e stuba só `/auth/v1/user` (valida JWT HS256 local) para as telas logadas. Nunca toca produção: Postgres temporário com
todas as migrations, app via `next build/start` com todas as variáveis externas fixadas (Google/Meta/e-mail desligados).

Integração com banco real (Vitest, `*.integration.test.ts`): sync Meta (manual → job → recuperação, concorrência, lotes), verba/performance, cenário financeiro/dashboard/cockpit. Pulam sozinhos sem as variáveis `E2E_*`; `E2E_ONLY=sync` roda só estes.

Cenários de navegador: `public-flow` (anônimo, celular: formulário → persistência/UTMs → lead qualificado e não qualificado → agendamento nativo →
confirmar/reagendar/cancelar → estado real do convite sem Google), `admin-flow` (editor logado: criar com slug sugerido → publicar →
link `/f/{slug}` anônimo), `smoke-pages` (todas as telas estáticas em viewport de celular: http, erro, rolagem horizontal).
**Simulado/ausente (não comprova integração real):** Google Calendar, Meta Pixel/CAPI, e-mail, GoTrue.
