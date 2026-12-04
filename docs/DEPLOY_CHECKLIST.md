# Qarvon OS — Checklist de implantação (nova instância Supabase + EasyPanel)

Checklist operacional para a PRIMEIRA implantação real do módulo de
tráfego pago (Meta Marketing API), contra uma instância Supabase nova e
um deploy real no EasyPanel. Não é um tutorial do zero: aponta para os
documentos que já têm o procedimento detalhado (`supabase/README.md`,
`supabase/BOOTSTRAP.md`, `docs/META_SETUP.md`, `docs/SECURITY.md`) e
sequencia a ordem correta entre eles.

**Nenhum item deste checklist foi executado nesta sessão.** Não há
instância Supabase real nem app Meta for Developers real disponíveis
aqui — tudo abaixo foi escrito a partir do código e dos documentos já
existentes, não validado contra infraestrutura real. Ver
`docs/PROGRESS.md` → "Pendências reais" para o que isso implica.

---

## 1. Configuração do novo Supabase

1. Provisionar a instância self-hosted (separada do ERP Santtorini —
   `supabase/README.md`).
2. Confirmar o destino da conexão antes de qualquer `psql`/CLI (nunca
   apontar para Santtorini por engano):
   ```sql
   select current_database(), inet_server_addr(), inet_server_port();
   ```
3. Anotar `SUPABASE_DB_URL` (connection string direta, service role) —
   usada nos passos 2, 3 e 6 abaixo.

## 2. Variáveis de ambiente

Todas em `.env.example` (nenhuma com prefixo `NEXT_PUBLIC_` exceto as
duas já marcadas). Preencher no ambiente do EasyPanel, nunca commitar:

| Variável | Server-only? | Gerar com | Observação |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | não | — | URL pública da instância |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | não | — | chave anon da instância |
| `SUPABASE_SERVICE_ROLE_KEY` | **sim** | — | nunca no client, nunca em log |
| `INTEGRATION_TOKEN_PEPPER` | **sim** | `openssl rand -base64 32` | ver `supabase/BOOTSTRAP.md` |
| `META_TOKEN_ENCRYPTION_KEY` | **sim** | `openssl rand -base64 32` | compartilhada entre Meta Conversions API e Meta Marketing API — trocar exige reprocessar tokens já salvos (`supabase/BOOTSTRAP.md` §"Importante") |
| `META_MARKETING_SYNC_SECRET` | **sim** | `openssl rand -hex 32` | autentica o job periódico (`app/api/jobs/meta-marketing-sync`) |
| `META_MARKETING_SYNC_INTERVAL_MINUTES` | **sim** | — | opcional, padrão 60 |

## 3. Ordem de aplicação das migrations

A ordem é o nome do arquivo (prefixo `YYYYMMDDHHMMSS`) — nunca aplicar
fora de ordem, nunca pular um arquivo. Duas formas equivalentes
(`supabase/README.md`):

```bash
# Opção 1: psql direto, em ordem, parando no primeiro erro
for f in supabase/migrations/*.sql; do
  echo "Applying: $f"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$f" || { echo "FALHOU em $f — pare e investigue"; break; }
done

# Opção 2: Supabase CLI
supabase db push --db-url "$SUPABASE_DB_URL"
```

Total atual: **59 migrations** (`ls supabase/migrations/ | wc -l`), de
`20260903120000_extensions_and_helpers.sql` até
`20261204130000_create_meta_marketing_alerts.sql`. Nenhuma foi aplicada
a uma instância real até hoje — esta será a primeira vez.

Depois de aplicar, regenerar os tipos TypeScript e conferir contra
`types/database.ts` (gerado manualmente nesta sessão, sem instância
real para validar):

```bash
supabase gen types typescript --db-url "$SUPABASE_DB_URL" > types/database.ts
git diff types/database.ts   # revisar diferenças antes de commitar
```

## 4. Bootstrap da organização

A organização Qarvon é criada pela própria migration
(`20260903120400_seed_qarvon_organization.sql`, idempotente) — nenhum
passo manual aqui além de confirmar que ela existe:

```sql
select id, name, timezone from public.organizations where name = 'Qarvon';
```

## 5. Cadastro dos três usuários

Procedimento completo em `supabase/BOOTSTRAP.md` §"Procedimento para
vincular um usuário" — repetir para cada um dos três usuários:

1. Criar o usuário no Supabase Auth (painel admin ou API admin);
   anotar o `id` (UUID).
2. Vincular o profile como service role (nunca pelo app/client):
   ```sql
   insert into public.profiles (id, organization_id, name, email, role, active)
   values (
     '<uuid-do-usuario-no-auth>',
     (select id from public.organizations where name = 'Qarvon'),
     'Nome da pessoa',
     'email@qarvon.com',
     'ADMIN', -- ou 'SALES'
     true
   );
   ```
3. Confirmar: login deve levar ao dashboard, nunca a `/sem-acesso`.

## 6. Testes SQL e RLS

```bash
supabase test db   # pgTAP, requer Supabase CLI + Docker locais
```

Arquivos existentes em `supabase/tests/database/` (9 arquivos, incluindo
`ad_accounts_isolation.sql` e `optimization_logs_isolation.sql` — ambos
do módulo de tráfego pago): confirmar que todos passam contra a
instância nova. Nenhum destes nunca rodou contra uma instância real até
hoje (`supabase/README.md` §"Testes de RLS" descreve a validação
empírica adicional já feita na fundação M0, antes deste módulo — repetir
o mesmo tipo de validação manual para `ad_accounts`/`campaigns`/
`ad_sets`/`ads`/`ad_metrics_daily`/`sync_log`/`budget_periods`/
`meta_marketing_alerts`):

- `anon` sem acesso a nenhuma tabela de negócio.
- `authenticated` sem profile (ou profile de outra organização) sem
  acesso a nenhuma linha.
- Isolamento cross-tenant nos dois sentidos (criar dado na organização A,
  confirmar que a organização B não vê).
- Confirmar que `campaigns`/`ad_sets`/`ads`/`ad_metrics_daily`/`sync_log`
  realmente **rejeitam** INSERT/UPDATE do role `authenticated` direto
  (só SELECT — migration `20261204101200_enable_rls_meta_marketing.sql`)
  e que o caminho real (`lib/meta-marketing/sync.ts`, via
  `createAdminClient()`) continua funcionando apesar disso.
- Confirmar que `meta_marketing_alerts` aceita INSERT/UPDATE apenas via
  a RPC `record_meta_marketing_alerts` (nenhuma policy direta para
  `authenticated` nessa tabela — ver migration
  `20261204130000_create_meta_marketing_alerts.sql`).

## 7. Configuração do Meta for Developers

Procedimento completo (criar app, permissões `ads_read` obrigatória,
usuário de sistema, geração de token) em `docs/META_SETUP.md` §1-3.

## 8. Validação de permissões

`docs/META_SETUP.md` §5 ("Validar a conexão") — a UI em
`/configuracoes/integracoes/meta-marketing` já expõe isso ("Buscar contas
na Meta" só funciona com token+permissão válidos). Confirmar
explicitamente:

- Token tem `ads_read` (obrigatória) nas contas que serão sincronizadas.
- Token NÃO tem `ads_management` (nunca solicitada — só leitura,
  `docs/specs/03-meta-marketing.md` §1).
- `META_AUTH_ERROR`/`META_PERMISSION_ERROR` aparecem corretamente na UI
  se o token for revogado/expirado (testável revogando o token
  temporariamente).

## 9. Primeira sincronização

1. Configurar o token em `/configuracoes/integracoes/meta-marketing`
   (`docs/META_SETUP.md` §4).
2. "Buscar contas na Meta" → vincular cada conta ao cliente certo.
3. Por conta: "Importar histórico" (até 12 meses, acompanhado de
   progresso na própria tela) **antes** de "Sincronizar agora" — a
   importação histórica já sincroniza entidades, então "Sincronizar
   agora" depois dela só cobre o incremental.
4. Confirmar em `sync_log` (histórico na tela do cliente) que o status
   final é `SUCCESS`, não `FAILED`.

## 10. Conferência de métricas com o Meta Ads Manager

Nenhuma automação faz essa conferência — é manual, uma vez, por conta,
depois da primeira sincronização:

1. Abrir a mesma conta no Meta Ads Manager, mesmo intervalo de datas do
   dashboard do Qarvon OS.
2. Comparar `spend`, `impressions`, `clicks`, `reach` (estes nunca usam
   `action_types`, risco de divergência é só de janela de data/fuso).
3. Comparar `leads`/`purchases`/`conversations_started` — aqui SIM pode
   haver divergência real: `lib/meta-marketing/action-types.ts` escolhe
   um `action_type` por prioridade (nunca soma dois candidatos — ver
   `docs/DECISIONS.md` "Etapa D (auditoria + automação)"), mas a lista de
   candidatos foi escrita sem nenhuma chamada real à API ainda. Se a
   conferência divergir, o ajuste é nessa lista, não no código de
   agregação.
4. **Não declarar a integração validada só por esta sessão ter
   implementado o código** — só depois desta conferência manual contra
   dados reais.

## 11. Configuração dos jobs periódicos

O endpoint (`POST /api/jobs/meta-marketing-sync`, autenticado por
`META_MARKETING_SYNC_SECRET`) só sincroniza quando **chamado** — ele
próprio não agenda nada. Configurar no EasyPanel:

1. No mesmo projeto do Qarvon OS, criar um serviço do tipo **Cron Job**
   (recurso nativo do EasyPanel para rodar um comando em um schedule
   cron, num container próprio).
2. Schedule: `0 * * * *` (a cada hora, alinhado ao padrão de
   `META_MARKETING_SYNC_INTERVAL_MINUTES=60`) — ajustar os dois juntos se
   mudar o intervalo.
3. Comando (a imagem do Cron Job só precisa ter `curl`; a maioria das
   imagens base do EasyPanel já tem):
   ```bash
   curl -sf -X POST \
     -H "Authorization: Bearer $META_MARKETING_SYNC_SECRET" \
     https://<domínio-do-qarvon-os>/api/jobs/meta-marketing-sync
   ```
   `-f` faz o `curl` falhar (exit code != 0) em resposta HTTP de erro —
   importante para o EasyPanel registrar a execução como falha, não
   como sucesso silencioso.
4. Expor `META_MARKETING_SYNC_SECRET` como variável de ambiente do
   serviço Cron Job (mesmo valor configurado no serviço principal do
   Qarvon OS) — nunca hardcoded no comando.
5. **Alternativa**, se o EasyPanel usado não tiver o recurso Cron Job:
   cron dentro do próprio container do Qarvon OS (`crontab`/`supercronic`
   na imagem Docker) rodando o mesmo `curl` contra `localhost`. Mais
   simples de configurar no EasyPanel, mas acopla o agendamento ao
   processo da aplicação (reiniciar o container reinicia o schedule).
6. Confirmar funcionando: checar a resposta JSON do endpoint
   (`{"success": true, "checked": N, "results": [...]}`) na primeira
   execução manual (`curl` do passo 3 rodado à mão), e depois confirmar
   que `sync_log` recebe novas linhas sem intervenção manual pelas horas
   seguintes.

A existência do código (`app/api/jobs/meta-marketing-sync/route.ts`) **não
é, por si só, um agendamento funcionando** — só os passos 1-6 acima
tornam isso real.

## 12. Deploy no EasyPanel

1. Build de produção (`npm run build`) — já validado nesta sessão
   (Turbopack, sem erros).
2. Variáveis de ambiente (seção 2) configuradas no serviço do EasyPanel
   antes do primeiro deploy — a aplicação falha ao iniciar sem
   `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Deploy do serviço principal (Next.js).
4. Deploy do serviço Cron Job (seção 11) — serviço separado, mesmo
   projeto.
5. Smoke test pós-deploy: login com um dos três usuários (seção 5),
   `/trafego-pago` carrega sem erro, `/configuracoes/integracoes/
   meta-marketing` carrega sem erro.
