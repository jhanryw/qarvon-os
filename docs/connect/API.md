# API externa v1

Base: `https://os.qarvon.com/api/connect/v1`. Uso por n8n, ERP e sistemas dos clientes. Nunca dê acesso ao banco.

## Autenticação
`Authorization: Bearer qc_…`. Chaves são criadas em Connect → empresa → Integrações, exibidas uma vez, valem só para aquela empresa e podem ser revogadas. Limite: 120 requisições por minuto por chave. Corpo até 64 KB.

| Escopo | Libera |
|---|---|
| `contacts:write` | criar/atualizar contato, tags, consentimento |
| `events:write` | registrar eventos |
| `templates:read` | listar templates |
| `messages:write` / `messages:read` | solicitar envio / consultar situação |
| `automations:trigger` | disparar automação autorizada |
| `connections:read` | estado das conexões |

## Referência a contato
`contact_id`, ou `phone`, ou `external_id` + `source` (o mesmo `source` usado na criação; padrão `API`).

## Rotas
### POST /contacts
Cria ou atualiza. `201` novo, `200` atualizado.
```json
{ "phone": "+5511988887777", "name": "Maria", "external_id": "123", "source": "ERP", "tags": ["vip"],
  "custom_fields": { "placa": "ABC1D23" }, "due_at": "2027-01-10" }
```
Outros campos: `relationship_status`, `birth_date`, `joined_at`, `cancelled_at`, `unit`, `region`, `consultant`. Cadastrar **não** concede consentimento.

### POST /contacts/{id}/tags
`{ "tags": ["inadimplente"] }`

### POST /contacts/{id}/consent
`{ "purpose": "MARKETING", "granted": true, "evidence": "Aceite no checkout em 02/01" }` (`purpose`: `MARKETING` ou `UTILITY`). Quem se descadastrou só é reativado manualmente (`409 OPTED_OUT`).

### POST /events
Idempotente por (`type`, `external_id`).
```json
{ "phone": "+5511988887777", "type": "sale.confirmed", "external_id": "pedido-991", "data": { "amount": 149.9 } }
```
Tipos com efeito conhecido: `sale.created`, `sale.confirmed` (atualiza compras), `payment.confirmed` (envie `data.due_at` para suprimir o lembrete daquele vencimento), `cancellation`. Outros nomes podem disparar automações de "Evento externo".

### GET /templates
### POST /messages
Header obrigatório `Idempotency-Key`.
```json
{ "phone": "+5511988887777", "number_id": "uuid opcional se houver um só",
  "template": { "name": "lembrete", "language": "pt_BR", "variables": { "body": ["contact.name"] } } }
```
Ou `"text": "…"` (só dentro da janela de 24 h). `202` com `{ id, status, scheduled_for }`; `409 SEND_BLOCKED` explica a trava (envios desligados, modo de teste, sem consentimento, descadastrado etc.).

### GET /messages/{id}
`status`: `QUEUED`, `SENDING`, `ACCEPTED`, `SENT`, `DELIVERED`, `READ`, `FAILED`, `CANCELLED`, `UNKNOWN` (incerto: não é reenviado).

### POST /automations/{id}/trigger
A automação precisa estar ligada, com gatilho "Evento externo" e o mesmo nome de evento.
`{ "event": "carrinho.abandonado", "phone": "+5511988887777", "idempotency_key": "carrinho-55" }`

### GET /connections

## Erros
`401 UNAUTHORIZED` · `403 FORBIDDEN` (escopo) · `404 NOT_FOUND` · `409` · `422 VALIDATION_ERROR` · `429 RATE_LIMITED` · `500`.

## Webhooks de saída
Eventos: `contact.created`, `status.changed`, `cancellation`, `sale.confirmed`, `payment.confirmed`, `message.received`, `message.status`. Além disso, o passo "Executar webhook" de uma automação envia `automation.webhook`.
Corpo: `{ "id", "event", "created_at", "data" }`. Headers `X-Qarvon-Timestamp` e `X-Qarvon-Signature: sha256=HMAC_SHA256(segredo, "<timestamp>.<corpo cru>")`. Valide a assinatura, rejeite timestamp antigo e use `id` para deduplicar. Responda 2xx em até 10 s; há até 6 tentativas com espera crescente.

## Santtorini (ERP)
O ERP continua sendo a fonte da verdade e só chama esta API: contato em `POST /contacts` (`source: "ERP"`), venda e pagamento em `POST /events`, pós-venda/recompra/carrinho por automações. RFM sai dos campos de compra alimentados por `sale.confirmed`, usáveis nos segmentos. Não toca PDV, estoque, marketplaces nem CAPI. O adaptador dentro do ERP não foi escrito (repositório fora deste workspace).
