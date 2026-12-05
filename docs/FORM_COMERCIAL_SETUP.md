# Qarvon OS — Integração com o Formulário Comercial (LP)

Revisão da integração server-to-server entre a landing page comercial da
Qarvon e o Qarvon OS (`POST /api/integrations/leads`,
`lib/integrations/leads/*`). Este documento não altera nada no
repositório separado da LP — qualquer ajuste do lado da LP precisa de
autorização explícita e publicação própria naquele repositório.

## 1. O que já está implementado (revisado nesta etapa)

- **Autenticação**: Bearer token, nunca a service role do Supabase. O
  token em texto puro só existe no momento da geração (`openssl rand
  -base64 32`, ver `supabase/BOOTSTRAP.md` §"Provisionar credencial de
  integração") — o Qarvon OS guarda apenas o hash (`integration_credentials.token_hash`,
  calculado com `INTEGRATION_TOKEN_PEPPER`).
- **Idempotência**: cada submissão traz `external_submission_id` (gerado
  pela própria LP). Uma reenvio com o mesmo id é tratado como replay —
  sempre responde `200` com `duplicate_submission: true`, nunca cria um
  segundo lead/submissão (`lib/integrations/leads/service.ts`,
  `createLeadFromIntegration`).
- **Leads abandonados/progresso parcial**: a LP pode enviar
  `event_type: "progress"` a qualquer momento do formulário, sem precisar
  de um lead completo ainda — registrado via `recordLeadFormEvent`, nunca
  cria uma linha em `leads`.
- **Leads desqualificados**: `event_type: "disqualified"` tem o mesmo
  tratamento — fica registrado como evento de funil (auditável), não como
  lead comercial.
- **Redirecionamento ao agendamento**: `event_type: "calendar_redirect"`
  registra o momento em que a LP redirecionou o visitante para o link de
  agendamento comercial — não gera o link em si (isso é responsabilidade
  da própria LP/agenda pública, `/agendar/[token]`).
- **Conversão para cliente**: um lead criado por este endpoint segue o
  mesmo pipeline comercial humano (`/crm/pipeline`) — a conversão
  lead→cliente é a mesma regra de negócio central já usada para leads
  criados manualmente (CLAUDE.md §9), sem caminho especial para leads de
  formulário.
- **Log de atividade**: cada submissão nova e cada evento de funil geram
  histórico auditável (mesmo princípio de CLAUDE.md §6 — não sobrescrita,
  sempre histórico).

## 2. O que este endpoint explicitamente não faz

- Não enriquece o lead com campos como e-mail, nota ou temperatura — isso
  é feito manualmente depois, no CRM (`lib/integrations/leads/schema.ts`
  usa uma whitelist deliberadamente menor que a do CRM humano).
- Não valida formato de WhatsApp com Zod (só tamanho) — formato inválido
  é detectado depois, na regra de negócio (`QARVON_INVALID_WHATSAPP`),
  retornando `422` para a LP poder corrigir e reenviar.

## 3. Variáveis de ambiente necessárias

| Variável | Uso |
|---|---|
| `INTEGRATION_TOKEN_PEPPER` | Segredo usado para gerar/validar o hash dos tokens de `integration_credentials`. Sem ela, o endpoint responde `500` (`INTERNAL_ERROR`) para toda requisição — nunca falha silenciosamente nem aceita qualquer token. |

## 4. Provisionamento da credencial

Procedimento manual já documentado em `supabase/BOOTSTRAP.md` (seção de
`integration_credentials`) — gerar o token, calcular o hash com o mesmo
pepper do ambiente, inserir a linha manualmente via SQL. Rotação e
desativação também documentadas ali. Não repetido aqui para não ter duas
fontes de verdade sobre o mesmo procedimento.

## 5. Roteiro de validação manual (VPS)

1. Confirmar `INTEGRATION_TOKEN_PEPPER` configurado no EasyPanel.
2. Provisionar (ou confirmar já existente) uma credencial de integração
   para a LP, seguindo `supabase/BOOTSTRAP.md`.
3. Em `/configuracoes/integracoes`, confirmar que "Formulário comercial"
   aparece como credencial configurada (card lê apenas presença/estado da
   credencial, nunca o token).
4. Enviar manualmente (ex.: `curl` com o Bearer token real) uma submissão
   de teste completa — confirmar `201` e o lead aparecendo em
   `/crm/pipeline`.
5. Reenviar exatamente a mesma submissão (mesmo `external_submission_id`)
   — confirmar `200` com `duplicate_submission: true` e que nenhum lead
   duplicado foi criado.
6. Enviar um evento `event_type: "progress"` com um `external_submission_id`
   novo — confirmar que nenhum lead foi criado, apenas um evento de funil
   registrado.
7. Enviar um evento `event_type: "disqualified"` — mesma confirmação.
8. Enviar um evento `event_type: "calendar_redirect"` — confirmar o
   registro do evento.
9. Qualificar manualmente um lead criado no passo 4 pelo pipeline e
   confirmar a conversão para cliente segue a regra padrão (sem atalho
   para leads de formulário).
10. Testar um envio com Bearer token inválido/ausente — confirmar `401`.
11. Testar um corpo malformado — confirmar `422` com os `issues` do Zod.

Esta integração não foi validada em produção até confirmação do
proprietário nos passos acima.
