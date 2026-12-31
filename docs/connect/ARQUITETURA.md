# Arquitetura

```
Meta ──webhook──▶ /api/connect/webhooks/meta ─▶ connect_webhook_events ─┐
ERP/n8n ─API──▶ /api/connect/v1 ─────────────────────────────────────┐  │
Telas /connect ─▶ server actions ─▶ lib/connect ◀── connectTick (worker, job, pós-webhook)
                                        │
                                Postgres (connect_*)  ──▶ Graph API
```

- `lib/connect`: motor único. `messaging` (fila e envio), `guard` (travas), `onboarding`, `webhooks`, `contacts`, `segments`, `templates`, `campaigns`, `automations`, `ai`, `integrations`, `outbound`, `api`, `worker`.
- Empresa = `connect_companies` (opcionalmente ligada a um cliente). Toda linha tem `organization_id` + `company_id`; FKs compostas.
- RLS: usuários autenticados só leem, por organização e papel. Segredos e chaves não têm grant. Escritas pelo servidor, depois de autorizar e conferir a empresa.
- Segredos cifrados na aplicação (AES-256-GCM, amarrados a empresa e recurso).
- Fila no Postgres (`for update skip locked`); sem Redis nem worker externo.
- Travas de envio: servidor → empresa (ligado/bloqueio) → modo de teste → consentimento/supressão → janela de 24 h → horário, frequência.
- Envio de resultado incerto vira `UNKNOWN` e não é repetido.
- Permissões: `connect.manage` (ADMIN) e `connect.use` (ADMIN, SALES: conversas e contatos). PRODUCTION não acessa.

Decisões e fatos da documentação da Meta: [PLANO.md](PLANO.md).
