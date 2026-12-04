# Spec 05 — CRM, evolução (Fase 4)

Status: CRM base já implementado e preservado (`docs/AUDIT.md`,
`docs/PRODUCT.md` §3-13). Esta spec cobre apenas a evolução pendente —
requisitos registrados, não implementados nesta sessão.

## 1. Integração com o formulário próprio

Repositório `github.com/jhanryw/form` continua funcionando
independentemente até esta integração. Aproveitar o endpoint de intake
público já existente (`app/api/integrations/leads/route.ts`,
`lib/integrations/leads/`) — não criar um segundo endpoint.

O CRM deve receber: leads completos, leads incompletos (quando houver
dado identificável e autorização adequada), leads desqualificados, leads
de indicação, leads cadastrados manualmente, origem e parâmetros de
atribuição.

## 2. Conversão lead → cliente

Ao fechar (WON), permitir selecionar os serviços contratados e converter
o lead em cliente (`clients`/`client_services`, `docs/specs/02-clients.md`)
**sem duplicar registro** — se o lead já corresponder a um cliente
existente (reaproveitamento comercial), vincular ao cliente existente em
vez de criar um novo.

## 3. Fluxo comercial (já implementado)

Lead recebido → Contato → Reunião → Proposta → Negociação → Fechamento →
Perdido/acompanhamento futuro. Sem vendedores com comissão, sem disparo
em massa nesta fase.
