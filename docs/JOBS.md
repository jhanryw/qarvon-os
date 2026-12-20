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
