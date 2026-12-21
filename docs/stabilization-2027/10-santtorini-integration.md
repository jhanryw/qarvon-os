# Cockpit ← ERP Santtorini (arquitetura; nada implementado no ERP)
Princípio: o OS **não** acessa o banco do ERP. O ERP publica indicadores agregados por API autenticada; o OS consulta, valida, guarda snapshot agregado e mostra no cockpit. Indisponibilidade do ERP nunca bloqueia o cockpit da Qarvon (mostra último snapshot válido + "desatualizado").

## Contrato v1 — `GET {ERP}/api/v1/kpis?from=YYYY-MM-DD&to=YYYY-MM-DD`
Auth: `Authorization: Bearer <token somente leitura, escopo kpis:read, rotacionável>`. Resposta:
```json
{ "version":"1", "snapshot_id":"uuid", "generated_at":"ISO-8601", "timezone":"America/Sao_Paulo", "currency":"BRL",
  "period":{"from":"...","to":"..."},
  "metrics":[{"key":"net_revenue","value":123.45,"unit":"BRL","reliability":"OK|PARTIAL|UNAVAILABLE","note":null}] }
```
Chaves iniciais (só as que o ERP conseguir calcular com confiança): `gross_revenue, net_revenue, gross_margin, result, cash, orders, avg_ticket, stock_units, stock_value, sales_retail, sales_wholesale, sales_marketplace, media_spend, roas`. `value: null` = indisponível (nunca 0). Sem CPF, endereço, telefone, pedidos individuais ou dados de funcionários.
Idempotência: `snapshot_id` único; reenvio com o mesmo id não duplica. Erros: 401/403/429/5xx; OS faz retry com backoff e mantém o último snapshot válido. Frequência sugerida: 1x/hora.

## Estado
- Lado OS implementado e testado com mocks: contrato (`lib/external-kpis/contract.ts`), coleta/snapshots (`lib/external-kpis/sync.ts`), job `POST /api/jobs/santtorini-kpis` (segredo `SANTTORINI_JOBS_SECRET`), painel no Cockpit com último snapshot válido e "desatualizado". Indisponibilidade do ERP nunca bloqueia o cockpit.
- Não há código do ERP neste repositório; **nada foi criado no ERP nem dados fictícios**. Dependem de você: o ERP expor `GET /api/v1/kpis` conforme o contrato, emitir o token somente leitura e configurar no OS a URL/token (variáveis do job). Sem isso o painel mostra "indisponível" (nunca zero).
