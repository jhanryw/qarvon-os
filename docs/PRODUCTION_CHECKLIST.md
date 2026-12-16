# Checklist de produção — Growth, Performance, Verba e Notificações

Nada aqui foi conferido em produção: quem marca é o proprietário, na aplicação hospedada.

## 1. Variáveis no EasyPanel (aplicação)
| Variável | Sem ela |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | app, jobs e páginas públicas não funcionam |
| `META_TOKEN_ENCRYPTION_KEY`, `META_MARKETING_SYNC_SECRET` | sem sincronização Meta |
| `META_MARKETING_SYNC_INTERVAL_MINUTES` = `55` | padrão 60; com cron de 15 min, 55 mantém a sincronização de hora em hora |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | central funciona; push não sai |
| `FINANCIAL_JOBS_SECRET`, `PRODUCTION_JOBS_SECRET` | Cockpit acusa rotinas sem execução |
| `PUBLIC_CALCULATOR_HOST`, `PUBLIC_FORMS_HOST` | domínios públicos sem isolamento próprio |

## 2. Cron jobs
- `meta-marketing-sync`: `*/15 * * * *` (comando em `DEPLOY_CHECKLIST.md`, seção 7). Dispara sincronização, alertas, verba, relatório, notificações e push.
  - Cada conta é consultada na Meta no máximo uma vez por intervalo, também quando falha. Verba, relatório e alertas leem só o banco.
  - Execução ainda em andamento: a seguinte é recusada, sem duplicar. Concorrência: `META_MARKETING_SYNC_CONCURRENCY` (padrão 2).
  - Se os logs mostrarem limite de chamadas da Meta, aumentar o intervalo antes de mexer no cron.
- `financial-generation` e `production-recurrence`: `0 6 * * *`.

## 3. Configuração dentro do sistema
- [ ] Conexão Meta validada e contas vinculadas a clientes, com sincronização automática ligada.
- [ ] `/trafego-pago/performance`: horário (08:00), tolerâncias, mínimos e idade máxima do dado.
- [ ] Ficha do cliente → Inteligência de Performance: modelo, nicho e meta de custo. Sem modelo, fica sem classificação.
- [ ] Ficha → Verba da conta: modalidade, saldo atual e, a cada recarga, o lançamento. Sem saldo não há autonomia nem alerta.
- [ ] Biblioteca de referências (208 nichos: entrega separada). Sem referência, não há comparação com o mercado.
- [ ] Calculadora pública: referências aprovadas.
- [ ] Cada ADMIN/SALES: instalar, ativar e enviar teste em `/notificacoes`.

## 4. Diagnóstico (SQL Editor, somente leitura)
```sql
-- jobs nas últimas 24 h
select job_name, status, count(*), max(started_at) from job_runs
 where organization_id is null and started_at > now() - interval '24 hours' group by 1,2 order by 1,2;
-- contas sem coleta recente
select name, last_synced_at, auto_sync_enabled from ad_accounts
 where client_id is not null and removed_at is null order by last_synced_at nulls first;
-- contas sem saldo informado
select a.name from ad_accounts a where a.client_id is not null and a.removed_at is null
   and not exists (select 1 from ad_budget_entries e where e.ad_account_id = a.id);
-- fila de push
select status, count(*), max(attempts) from push_deliveries group by 1;
-- aparelhos ativos
select count(*) filter (where revoked_at is null) ativos, count(*) total from push_subscriptions;
```

## 5. Conferência após publicar
- [ ] Executar o cron uma vez: `success: true`, sem `error_code` em `job_runs`.
- [ ] Cockpit, relatório e ficha mostram a mesma situação de um cliente. O relatório é uma foto do horário em que foi gerado; Cockpit e ficha são do momento.
- [ ] Tocar numa notificação sem sessão: login e volta ao cliente.
- [ ] iPhone e Android: roteiro em `growth/PWA_PUSH.md`.
- [ ] `form.` e a calculadora pública respondem 404 em `/sw.js` e `/notificacoes`.

## 6. Operação
- Diário: resumo às 08:00 e alertas críticos. Registrar recargas no dia em que forem feitas.
- Semanal: falhas em `job_runs` e em `push_deliveries`; contas sem saldo.
- Trocar chaves VAPID obriga reativar todos os aparelhos.
