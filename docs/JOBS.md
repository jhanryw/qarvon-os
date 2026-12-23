# Jobs periódicos

O Qarvon OS não agenda nada sozinho: um agendador externo chama três endpoints `POST`, autenticados por segredo. Usar **um** agendador (o que já estiver configurado no EasyPanel; n8n é alternativa, não os dois).

| Job | Endpoint | Segredo (app e agendador) | Frequência |
|---|---|---|---|
| `meta-marketing-sync` (sincroniza e avalia alertas) | `/api/jobs/meta-marketing-sync` | `META_MARKETING_SYNC_SECRET` | a cada hora (`0 * * * *`) |
| `financial-generation` | `/api/jobs/financial-generation` | `FINANCIAL_JOBS_SECRET` | 1x/dia (`0 9 * * *` UTC = 06:00 em Fortaleza) |
| `form-capi-retry` (reenvia eventos CAPI com falha) | `/api/jobs/form-capi-retry` | `FINANCIAL_JOBS_SECRET` | a cada 15 min (`*/15 * * * *`) |
| `production-recurrence` | `/api/jobs/production-recurrence` | `PRODUCTION_JOBS_SECRET` | 1x/dia (`0 9 * * *` UTC) |

Variáveis opcionais: `META_MARKETING_SYNC_INTERVAL_MINUTES` (60), `META_MARKETING_SYNC_CONCURRENCY` (2). Gerar segredos com `openssl rand -hex 32`. Confirme o fuso do agendador: o cron pode estar em UTC.

## EasyPanel (Cron Job)

```bash
curl -sf -X POST -H "Authorization: Bearer $FINANCIAL_JOBS_SECRET" https://<dominio>/api/jobs/financial-generation
```

## n8n

`Schedule Trigger` → `HTTP Request` (método POST, a URL acima, Header Auth `Authorization: Bearer <segredo>` guardado em Credentials, nunca no corpo do fluxo).

## Respostas

| HTTP | Significado |
|---|---|
| 200 | executado; `correlationId` e resultado por organização |
| 401 | segredo ausente ou errado |
| 409 | já existe execução do mesmo job em andamento |
| 500 | falha; detalhes no log do container |

Reexecução: repetir a chamada com o header `x-correlation-id: <id anterior>`; a tentativa é numerada. Execução travada há mais de 30 minutos é marcada `ABANDONED` na chamada seguinte. O trabalho é idempotente.

## Conferência (SQL Editor, somente leitura)

```sql
select job_name, status, attempt, started_at, duration_ms, processed_count, error_code, correlation_id
from public.job_runs where organization_id is null order by started_at desc limit 20;
```

`processed_count`: contas sincronizadas, registros financeiros criados ou tarefas geradas.

## Sincronização da Meta: execução e diagnóstico

Cada pedido vira um registro em `sync_log` processado em lotes; o progresso fica salvo e um reinício retoma do último lote. O cron (`*/15 * * * *`) agenda as periódicas; o worker interno do app executa/retoma a cada 60 s. Variáveis opcionais: `BACKGROUND_WORKER` (`off` desliga), `BACKGROUND_WORKER_INTERVAL_SECONDS` (60), `META_SYNC_LEASE_SECONDS` (120), `META_SYNC_UNIT_TIMEOUT_SECONDS` (240), `META_SYNC_RUN_BUDGET_SECONDS` (240).

Com `BACKGROUND_WORKER=off`, o cron continua sincronizando, mas a reentrega de push que falhou só acontece quando chega outro formulário ou reserva. Após um reinício no meio de um lote, a retomada espera a reserva vencer (cerca de 2 min).

**Antes de aplicar as migrations `20270116*`:** rode `supabase/maintenance/16_diagnostico_migrations_20270116.sql` (um `SELECT`) e confira se é o banco do OS (há `sync_log`, `ad_accounts` com datas recentes). A `20270116100000` aborta sem alterar nada se `sync_log` não existir; teste dos cenários: `bash supabase/tests/harness/meta-sync-migration.sh`.

Coleta para confirmar a causa das interrupções antigas (somente leitura; não retorna tokens). **Rodar antes de aplicar as migrations novas**, se possível:

```sql
select a.name, s.status, s.started_at, s.finished_at,
       round(extract(epoch from (s.finished_at - s.started_at)) / 60, 1) as minutos, left(s.error, 160) as erro
from public.sync_log s join public.ad_accounts a on a.id = s.ad_account_id
order by s.started_at desc limit 60;
```

No EasyPanel, no serviço do app: histórico de reinícios/deploys nos horários de `started_at`, gráfico de memória (queda brusca = possível OOM) e, nos logs, linhas com `meta-marketing` ou `sync:`.

Depois da publicação:

```sql
select a.name, s.kind, s.status, s.chunks_completed, s.chunks_total, s.attempts, s.heartbeat_at, s.next_attempt_at,
       left(s.last_error, 160) as ultimo_erro, s.diagnostic_id
from public.sync_log s join public.ad_accounts a on a.id = s.ad_account_id
order by s.started_at desc limit 20;
```
