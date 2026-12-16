# Qarvon OS — Checklist de Implantação e Publicação (EasyPanel + Supabase Self-Hosted)

Checklist operacional para a publicação da **V1** do Qarvon OS em produção no **EasyPanel**, conectado à instância **Supabase self-hosted** exclusiva do projeto (separada do ERP Santtorini).

> [!CAUTION]
> **Não execute deploy automático sem validação prévia.** Todo item abaixo deve ser conferido manualmente pelo responsável técnico / proprietário antes de liberar operação real.

> [!IMPORTANT]
> **Correção crítica de segurança/disponibilidade (Etapa 5, `docs/DECISIONS.md` #67):** até esta versão, `proxy.ts` redirecionava para `/login` qualquer visitante sem sessão em `/agendar/*` (link público de agendamento comercial) e em `/api/jobs/*` (os três jobs periódicos abaixo), pois o matcher só excluía `api/health`/`api/integrations` e `isPublicPath` só conhece `/login`. Na prática isso bloqueava totalmente o agendamento público de reuniões e os três cron jobs (toda chamada `POST` virava `405` depois do redirect). Corrigido adicionando `agendar` e `api/jobs` à exclusão do matcher. **Validar explicitamente após o deploy** (seção 9, itens 1 e 6) que `/agendar/[token]` e os três `POST /api/jobs/*` respondem sem redirecionar para `/login`.

> [!IMPORTANT]
> **Correção crítica — Google Calendar nunca conectava em produção (`docs/DECISIONS.md` #69):** confirmado com uma tentativa real do proprietário, dois bugs separados: (1) o callback OAuth redirecionava para o hostname interno do container (`https://0.0.0.0:3000/...`), nunca o domínio público — corrigido para usar a origem derivada de `GOOGLE_OAUTH_REDIRECT_URI`; (2) a RPC `upsert_google_calendar_connection` falhava com `SQLSTATE 42883` (`function public.pgp_sym_encrypt(text, text) does not exist`) porque `pgcrypto` está instalado no schema `extensions` nesta instância, não em `public` — **mesma causa raiz já corrigida para a Meta Marketing API**, mas nunca aplicada ao Google Calendar nem à Meta Conversions API (CAPI) mais antiga, que tinha o mesmo bug latente. Corrigido pela migration `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql` — **aplicar antes de tentar conectar o Google Calendar novamente**; sem ela, o erro `save_failed` se repete.

---

## 1. Backup prévio (obrigatório antes de mexer no banco ou container)

1. Confirmar que a conexão aponta para o banco do **Qarvon OS** (nunca Santtorini):
   ```sql
   select current_database(), inet_server_addr(), inet_server_port();
   ```
2. Gerar dump lógico completo do Postgres antes de aplicar qualquer migration pendente:
   ```bash
   pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
     -f "backup-qarvon-$(date +%Y%m%d-%H%M%S).dump"
   ```
3. Exportar/guardar uma cópia segura (fora do repositório Git) das variáveis de ambiente atuais configuradas no EasyPanel e do estado do serviço anterior (imagem/commit SHA atual) para rollback imediato.

---

## 2. Conferência e aplicação de migrations

O repositório possui **107 migrations** em `supabase/migrations/`, da `20260903120000_extensions_and_helpers.sql` até `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`.

1. Conferir quais migrations já foram aplicadas no banco self-hosted antes de rodar novas:
   - Especialmente atenção às migrations mais recentes (finalização da V1, ainda não aplicadas em nenhum ambiente conforme este documento é escrito):
     - `20261206130000_create_public_booking_link_system_function.sql`
     - `20261206130100_allow_proposal_items_delete_when_draft.sql`
     - `20261207110000_fix_contract_signed_at_date_type.sql`
     - `20261207110100_fix_contract_payable_idempotency_indexes.sql`
     - `20261207120000_financial_category_classification.sql`
     - `20261207130000_client_alignment_meetings.sql`
     - `20261209100000_production_task_recurrence_generation.sql` (coluna
       gerada `recurrence_anchor_date` + índice único — geração automática
       de tarefas recorrentes de produção)
     - `20261209110000_atomic_payment_registration_rpcs.sql` (RPCs
       `register_receivable_payment`/`register_payable_payment` — corrige
       atomicidade de pagamentos parciais concorrentes)
     - `20261209120000_remove_direct_payment_insert_policies.sql`
       (remove policies de INSERT diretas em receivable_payments/
       payable_payments — **aplicar sempre junto com a migration
       anterior**, nunca isoladamente: sem ela, o bypass de atomicidade
       descrito em `docs/DECISIONS.md` #68 continua aberto mesmo com a
       RPC já existindo)
     - `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`
       (corrige `pgp_sym_encrypt`/`pgp_sym_decrypt` para
       `extensions.pgp_sym_*` em 4 funções: as duas do Google Calendar
       e as duas da Meta Conversions API/CAPI, mais antiga —
       **pré-requisito para o Google Calendar conectar em produção**,
       `docs/DECISIONS.md` #69)
2. Aplicar **em ordem estrita de nome (`YYYYMMDDHHMMSS`)**, usando `supabase_admin` (ou usuário superuser/dono das tabelas do Supabase — ver `supabase/README.md`):
   ```bash
   # Opção 1: psql direto (parando no primeiro erro)
   for f in supabase/migrations/*.sql; do
     echo "Applying: $f"
     psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$f" || { echo "FALHOU em $f — pare e investigue"; break; }
   done

   # Opção 2: Supabase CLI (se histórico de migrations estiver sincronizado)
   supabase db push --db-url "$SUPABASE_DB_URL"
   ```
3. Nunca editar uma migration já aplicada. Em caso de falha, parar, restaurar o backup se necessário e corrigir via nova migration.
4. Confirmar organização e usuários (`supabase/BOOTSTRAP.md`):
   ```sql
   select id, name, timezone from public.organizations where name = 'Qarvon';
   select id, name, email, role, active from public.profiles;
   ```
5. Conferir tipos e testes de RLS:
   - Opcionalmente conferir `supabase gen types typescript --db-url "$SUPABASE_DB_URL"` contra `types/database.ts`.
   - Executar os testes pgTAP em `supabase/tests/database/` (9 arquivos) em ambiente com Docker/CLI ou validar manualmente `anon`/`authenticated`/cross-tenant conforme `supabase/README.md`.

---

## 3. Variáveis de ambiente (EasyPanel + Build Args)

Consultar `.env.example`. **Nunca commitar valores reais no Git.**

| Variável | Build Arg? | Server-only? | Origem / Geração | Estado / Observação |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Sim** (e runtime) | Não | URL pública do Supabase self-hosted | Obrigatória — app falha sem ela |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Sim** (e runtime) | Não | Chave `anon` assinada pelo `JWT_SECRET` real | Obrigatória — não usar chave `supabase-demo` |
| `SUPABASE_SERVICE_ROLE_KEY` | Não (runtime) | **Sim** | Chave `service_role` assinada pelo **`JWT_SECRET` real** da instância | **CRÍTICO:** substituir chave demo (`iss: supabase-demo`) para destravar `/agendar/[token]` e `POST /api/integrations/leads` |
| `INTEGRATION_TOKEN_PEPPER` | Não | **Sim** | `openssl rand -base64 32` | Obrigatória para intake de leads e tokens públicos de agendamento |
| `META_TOKEN_ENCRYPTION_KEY` | Não | **Sim** | `openssl rand -base64 32` | Cifragem `pgcrypto` (CAPI + Marketing API). Nunca trocar sem re-cifrar tokens |
| `META_MARKETING_SYNC_SECRET` | Não | **Sim** | `openssl rand -hex 32` | Autentica `POST /api/jobs/meta-marketing-sync` |
| `META_MARKETING_SYNC_INTERVAL_MINUTES` | Não | **Sim** | Número em minutos (padrão `60`) | Opcional |
| `FINANCIAL_JOBS_SECRET` | Não | **Sim** | `openssl rand -base64 32` | Autentica `POST /api/jobs/financial-generation` |
| `PRODUCTION_JOBS_SECRET` | Não | **Sim** | `openssl rand -base64 32` | Autentica `POST /api/jobs/production-recurrence` |
| `GOOGLE_OAUTH_CLIENT_ID` | Não | **Sim** | Google Cloud Console (Web App) | Necessária para conectar Google Calendar/Meet |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Não | **Sim** | Google Cloud Console | Necessária para Google Calendar/Meet |
| `GOOGLE_OAUTH_REDIRECT_URI` | Não | **Sim** | `https://<dominio>/api/google/oauth/callback` | Deve bater caractere a caractere no Google Console |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Não | **Sim** | `openssl rand -base64 32` | Chave própria (nunca reusar a da Meta) |
| `RESEND_API_KEY` | Não | **Sim** | Painel Resend | **Não usado na V1** (decisão do proprietário) — sem ela, e-mails de agendamento só logam no servidor (nunca o corpo); convidados são notificados pela notificação nativa do Google Calendar |
| `SCHEDULING_EMAIL_FROM` | Não | **Sim** | Remetente verificado no Resend | **Não usado na V1** — ver `docs/RESEND_SETUP.md` para se/quando for contratado |

> [!WARNING]
> O `Dockerfile` exige `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` tanto como **Build Arguments** quanto disponíveis no estágio final (`runner`), porque o bundle client embute em build-time e `proxy.ts`/`lib/supabase/server.ts` leem em runtime.

---

## 4. Build e verificação pré-deploy

Antes de publicar o commit no EasyPanel, confirmar localmente:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

> **Nota sobre build local vs Docker:** o `Dockerfile` executa `npm run build` dentro de `node:22-alpine` (`WORKDIR /app`). Em caso de erro local de IPC do Turbopack em macOS, testar também `docker build` local ou `npx next build --webpack` para validar compilação antes do push.

---

## 5. Deploy no EasyPanel

1. Configurar o serviço da aplicação no EasyPanel apontando para o repositório GitHub (branch `main` ou tag aprovada) usando o `Dockerfile` da raiz.
2. Definir **Build Arguments** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) e **Environment Variables** da seção 3.
3. Configurar porta interna do container: **`3000`**.
4. Configurar domínio HTTPS com TLS ativo (ex.: `https://os.qarvon.com`).
5. Disparar o build/deploy manualmente no painel do EasyPanel e acompanhar o log até o container subir como `healthy`.

---

## 6. Health checks

- Endpoint da aplicação: `GET /api/health` → deve responder `200 OK` com `{"status":"ok"}` (não toca banco e não exige sessão).
- O `Dockerfile` já define:
  ```dockerfile
  HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --quiet --spider http://127.0.0.1:3000/api/health || exit 1
  ```
- Confirmar que o proxy reverso / EasyPanel aponta o health check para `/api/health` na porta `3000`.

---

## 7. Jobs periódicos

1. **Sincronização da Meta Marketing API** (`POST /api/jobs/meta-marketing-sync`):
   - O endpoint existe, mas não agenda nada sozinho.
   - Quando a integração Meta Marketing API estiver configurada e validada:
     - Criar um serviço do tipo **Cron Job** no EasyPanel no mesmo projeto.
     - Schedule: `*/15 * * * *` com `META_MARKETING_SYNC_INTERVAL_MINUTES=55` (ver `PRODUCTION_CHECKLIST.md`).
     - Comando:
       ```bash
       curl -sf -X POST \
         -H "Authorization: Bearer $META_MARKETING_SYNC_SECRET" \
         https://<dominio-do-qarvon-os>/api/jobs/meta-marketing-sync
       ```
     - Expor `META_MARKETING_SYNC_SECRET` como variável de ambiente do Cron Job (mesmo valor do app principal).
     - Testar manualmente uma execução e conferir JSON `{"success": true, "checked": ..., "results": [...]}` e registros em `sync_log`.
2. **Geração de contas a receber/pagar (mensalidades contratuais e despesas recorrentes)**
   (`POST /api/jobs/financial-generation`, adicionado na Etapa 3 — antes só o
   botão manual **"Gerar contas do mês"** em `/financeiro` existia):
   - Idempotente (índice único por competência) — rodar mais de uma vez no
     mesmo dia/mês nunca duplica uma cobrança.
   - Criar um serviço do tipo **Cron Job** no EasyPanel no mesmo projeto.
   - Schedule: `0 6 * * *` (1x/dia, às 06:00 — qualquer horário serve, já
     que só a competência do mês atual é considerada).
   - Comando:
     ```bash
     curl -sf -X POST \
       -H "Authorization: Bearer $FINANCIAL_JOBS_SECRET" \
       https://<dominio-do-qarvon-os>/api/jobs/financial-generation
     ```
   - Expor `FINANCIAL_JOBS_SECRET` como variável de ambiente do app
     principal e do Cron Job (gerar com `openssl rand -base64 32`).
   - Testar manualmente uma execução e conferir JSON
     `{"success": true, "checked": ..., "results": [...]}` com
     `receivablesCreated`/`payablesCreated` por organização.
3. **Geração de tarefas recorrentes de produção**
   (`POST /api/jobs/production-recurrence`):
   - Idempotente (índice único por série + data de referência,
     migration `20261209100000`) — rodar mais de uma vez no mesmo dia
     nunca duplica a mesma ocorrência.
   - Criar um serviço do tipo **Cron Job** no EasyPanel no mesmo projeto.
   - Schedule: `0 6 * * *` (1x/dia).
   - Comando:
     ```bash
     curl -sf -X POST \
       -H "Authorization: Bearer $PRODUCTION_JOBS_SECRET" \
       https://<dominio-do-qarvon-os>/api/jobs/production-recurrence
     ```
   - Expor `PRODUCTION_JOBS_SECRET` como variável de ambiente do app
     principal e do Cron Job (gerar com `openssl rand -base64 32`).
   - Testar manualmente uma execução e conferir JSON
     `{"success": true, "checked": ..., "results": [...]}` com `created`
     por organização.
4. **Rotinas sem cron na V1 (comportamento intencional):**
   - Alertas de vencimento de contratos e clientes sem alinhamento recente: calculados na consulta ao abrir `/contratos` e `/dashboard` (nenhum envio de e-mail/notificação ainda — ver `docs/PROGRESS.md`).
   - Lembretes personalizados de reunião por e-mail: fora da V1 (decisão explícita do proprietário — ver `docs/DECISIONS.md`). Convidados de reunião são notificados pela notificação nativa do Google Calendar quando aplicável.

---

## 8. Integrações externas (pós-deploy)

- [ ] **Formulário (`form.qarvon.com`)**:
  - Confirmar se `integration_credentials` possui credencial ativa cujo hash usa o mesmo `INTEGRATION_TOKEN_PEPPER` do EasyPanel (`supabase/BOOTSTRAP.md`).
  - Confirmar no ambiente do `form.qarvon.com` a URL de destino e o token Bearer.
  - Enviar 1 submissão de teste identificável e verificar entrada em `lead_form_events` / `/crm`.
- [ ] **Google Calendar / Meet** (`/configuracoes/agenda`):
  - Cadastrar `GOOGLE_OAUTH_REDIRECT_URI` exata no Google Cloud Console.
  - **Aplicar `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql` antes de tentar conectar** — sem ela, a autorização termina em `google_error=save_failed` (`docs/DECISIONS.md` #69).
  - Conectar a conta Google de cada membro da equipe e **confirmar que o redirecionamento final usa o domínio público** (nunca `0.0.0.0` ou um IP interno) e termina em `?google_connected=1`, sem `google_error` na URL.
  - Validar cálculo de horários livres + criação de evento com Meet.
- [ ] **Meta Marketing API** (`/configuracoes/integracoes/meta-marketing`):
  - Seguir `docs/META_SETUP.md`: criar App Business + System User (`ads_read` apenas, nunca `ads_management`), salvar token na UI, clicar "Buscar contas na Meta", vincular clientes, importar histórico, sincronizar e **conferir manualmente números (`spend`, `impressions`, `clicks`, `leads`, `conversations_started`, `purchases`) contra o Meta Ads Manager**.
- [ ] **Meta Conversions API** (`/configuracoes/integracoes/meta`):
  - Configurar Pixel ID e access token se aplicável; validar disparo em `conversion_events` ao fechar um lead como Ganho.
  - Esta integração tinha o mesmo bug de pgcrypto do Google Calendar, corrigido na mesma migration `20261209130000` — se já havia um token salvo antes desta migration, **confirmar que ele ainda é lido corretamente** (reconfigurar o token se a primeira tentativa de salvar tiver falhado silenciosamente antes da correção).
- [ ] **E-mail transacional (Resend)**:
  - Quando contratado, configurar `RESEND_API_KEY` e `SCHEDULING_EMAIL_FROM` (domínio verificado) e testar recebimento de confirmação/cancelamento/reagendamento.

---

## 9. Testes de fumaça (smoke tests pós-deploy)

Executar na ordem abaixo após o container subir:

1. `GET https://<dominio>/api/health` → `200 {"status":"ok"}`.
2. Acessar `/login` e autenticar com um usuário real → deve redirecionar para `/dashboard` (nunca `/sem-acesso`).
3. Abrir `/dashboard` → indicadores gerenciais carregam sem erro 500.
4. Abrir `/clientes`, `/producao`, `/crm/pipeline`, `/contratos`, `/financeiro`, `/agenda` → todas carregam sem erro 500.
5. Testar `/contratos/[id]` → abrir PDF de uma minuta (`/api/contratos/[id]/pdf`) para validar `@react-pdf/renderer` em produção Linux.
6. **Em uma janela anônima (sem cookie de sessão)**, abrir `/agendar/[token]`
   com um token real gerado em `/crm` ou `/clientes/[id]` → deve renderizar
   a página de agendamento (nunca redirecionar para `/login`); confirmar
   após corrigir `SUPABASE_SERVICE_ROLE_KEY` (ver seção 3). Testar também
   `/agendar/cancelar/[token]` e `/agendar/reagendar/[token]`.
7. Disparar manualmente cada `POST /api/jobs/{financial-generation,production-recurrence,meta-marketing-sync}`
   com o Bearer token correto (seção 7) e confirmar resposta JSON
   `{"success": true, ...}` — nunca um redirect/405 (regressão coberta
   pela correção de `proxy.ts`, `docs/DECISIONS.md` #67).
8. Testar 1 registro reversível (ex.: criar tarefa de teste em `/producao` e arquivar; gerar contas do mês em `/financeiro` se houver contrato ativo de teste ou conferir estado vazio).
9. Remover/arquivar qualquer dado de teste antes de iniciar o onboarding dos clientes reais.

---

## 10. Monitoramento de erros

- **Logs do container Next.js (EasyPanel)**: acompanhar stdout/stderr nas primeiras 48h após subida, observando:
  - Falhas estruturadas via `logSupabaseError` (sem vazar secrets).
  - Respostas `401` ou `500` em `/api/integrations/leads`, `/api/google/oauth/callback`, `/api/contratos/[id]/pdf` e `/api/jobs/meta-marketing-sync`.
  - Logs de envio/fallback de e-mail (`lib/scheduling/email.ts`) quando Resend ainda não estiver configurado.
- **Logs no banco / UI**:
  - `sync_log`: verificar falhas de sincronização ou locks travados em `/trafego-pago/[clientId]`.
  - `conversion_events`: acompanhar status de eventos Meta CAPI em `/configuracoes/integracoes/meta`.
  - `meta_marketing_alerts`: alertas ativos exibidos no `/dashboard` e em `/trafego-pago/[clientId]`.

---

## 11. Estratégia de rollback

1. **Rollback apenas de código/container (sem alteração de schema incompatível)**:
   - No EasyPanel, reimplantar o commit/imagem anterior estável e validar `GET /api/health` + smoke test de login/rotas.
2. **Rollback com migration recém-aplicada que causou regressão**:
   - **Antes de haver dados reais novos em produção:** restaurar o dump lógico criado na Seção 1 (`pg_restore`) para um estado limpo ou aplicar uma nova migration corretiva para frente (preferencial se já houver operação real gravada).
   - **Nunca** editar ou apagar migrations já aplicadas em produção (`CLAUDE.md` §4); toda correção após uso real deve ser feita via nova migration versionada.
3. **Rollback de job ou integração externa**:
   - Pausar/desabilitar o serviço Cron Job no EasyPanel se `/api/jobs/meta-marketing-sync` causar erro recorrente.
   - Desativar a integração na UI (`/configuracoes/integracoes/meta-marketing` ou `meta`) ou `update public.integration_credentials set active = false` sem derrubar o restante do Qarvon OS.

> Atualização 2026-12-13: registro de execuções, reexecução, n8n e respostas dos jobs em `docs/JOBS.md`.

> Publicação do Executive Cockpit: seguir `docs/cockpit/IMPLANTACAO.md`.
