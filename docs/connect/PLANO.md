# Qarvon Connect — plano técnico

Plataforma de comunicação via WhatsApp Business Platform dentro do Qarvon OS. Início: 30/12/2026.

## 1. Auditoria (estado antes do Connect)

| Área | Situação | Consequência |
|---|---|---|
| Stack | Next 16 (App Router, standalone), Supabase self-hosted, Docker/EasyPanel | Mantida, sem serviço novo |
| Organização | Uma organização (Qarvon); empresas atendidas são `clients` | "Empresa" do Connect = `connect_companies`, 1:1 com um `client` |
| Papéis | `ADMIN`, `SALES`, `PRODUCTION` | ADMIN configura; SALES atende e gerencia contatos; PRODUCTION não acessa |
| RLS | Helpers `current_profile_organization_id()` / `current_profile_role()` | Reutilizados |
| Segredos | Meta usa `pgp_sym_*` no banco | Connect cifra na aplicação (AES-256-GCM, AAD = empresa+recurso): a chave nunca vai ao banco |
| Fila | Worker no processo (`lib/background-worker.ts`) + jobs HTTP + `job_runs` | Reutilizado; fila no Postgres com `for update skip locked`. Redis não é necessário no volume previsto |
| WhatsApp experimental | Token global em env, `WHATSAPP_ORGANIZATION_ID` fixa, envio só de teste | Substituído (já revertido da `main`). O Connect não usa nem altera `whatsapp_messages` |
| Webhooks Meta | Nenhum neste repositório | Criado `/api/connect/webhooks/meta`. Verificar no painel se o app já tem callback em outro objeto/produto |
| Marketing API | Somente leitura, módulo próprio | Não alterada |
| Testes | Vitest + Postgres/PostgREST/Playwright descartáveis (`supabase/tests/e2e`) | Reutilizados |
| ERP Santtorini | Repositório não está neste workspace | Contrato de API/webhook definido; adaptador no ERP fica pendente |
| SGA | Sem documentação nem credenciais | Contrato + fixtures; conector real bloqueado |

## 2. Fatos da documentação oficial (consultada em 30/12/2026)

- Embedded Signup v5 ativa o onboarding do app Business por padrão; v2/v3 descontinuadas. Evento `message` `WA_EMBEDDED_SIGNUP` com `FINISH`, `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`, `CANCEL`, `ERROR`; v5 usa `messaging_account_ids`, `primary_waac_ids`, `business_id`, `is_on_biz_app`.
- `code` vale 5 minutos; troca em `GET /oauth/access_token`. Inscrição: `POST /{waba}/subscribed_apps`.
- Coexistence: não chamar `register`/`deregister`; confirmar por `GET /{phone}?fields=is_on_biz_app,platform_type`; sincronizar em até 24 h com `POST /{phone}/smb_app_data` (`smb_app_state_sync`, depois `history`), uma vez cada; recusa de histórico = erro `2593109`; vazão fixa de 20 mps.
- Webhooks: assinatura `X-Hub-Signature-256` sobre o corpo cru; reentrega por até 7 dias, com duplicatas e lotes.
- Usuários podem chegar sem telefone, só com BSUID (`user_id`); envio usa `recipient`.
- Marketing Messages API: `POST /{phone}/marketing_messages`, só templates MARKETING, elegibilidade em `marketing_messages_onboarding_status`; suporte a Coexistence **não** está documentado.
- `131049` (limite de saúde do ecossistema) e `131050` (usuário recusou marketing): não reenviar. Par: 1 msg/6 s (`131056`). Vazão: `130429`.
- `debug_token` não aparece nas páginas de Embedded Signup; usamos o endpoint padrão do Facebook Login e, como segunda prova, lemos o próprio ativo com o token.

## 3. Decisões

1. O Connect amplia o escopo do OS para atender empresas-clientes, a pedido do proprietário. Continua sem login para clientes finais: a equipe Qarvon opera; sistemas dos clientes usam a API com chave por empresa.
2. Toda tabela tem `organization_id` + `company_id`; chaves estrangeiras compostas impedem referência entre empresas.
3. `authenticated` só lê (RLS por organização e papel). Escrita somente no servidor, após autorização, com filtro de empresa obrigatório.
4. A própria tabela de mensagens é a fila de saída (`status = QUEUED`).
5. POST de envio com resultado incerto (timeout/5xx sem erro) vira `UNKNOWN` e **não** é repetido.
6. Três travas de envio: `CONNECT_SENDING_ENABLED` (servidor), `sending_enabled` + `emergency_stop` (empresa) e `test_mode` com lista de destinatários (padrão ligado).
7. Automações, IA e campanhas nascem desativadas/rascunho.
8. Segmentos são avaliados em TypeScript (função pura testável), sem montar SQL a partir de filtro do usuário.
9. Versão da Graph API configurável (`CONNECT_GRAPH_VERSION`, padrão `v27.0`).

## 4. Módulos, dependências e critérios de aceite

| # | Entrega | Depende de | Aceite |
|---|---|---|---|
| 1 | Schema, RLS, fila | — | Migrations aplicam do zero; SQL de isolamento passa |
| 2 | Cripto, cliente Graph, travas de envio | 1 | Testes: token nunca em claro; envio bloqueado por cada trava |
| 3 | Embedded Signup, Coexistence, reconexão | 2 | Testes com Graph simulado; real depende de homologação |
| 4 | Webhooks, idempotência, DLQ | 1–2 | Assinatura inválida 401; duplicata ignorada; status não regride |
| 5 | Contatos, consentimento, CSV | 1 | Dedupe; opt-out bloqueia marketing |
| 6 | Templates | 2 | Sincroniza, cria, edita, exclui (simulado) |
| 7 | Segmentos e campanhas | 5–6 | Pausa/cancelamento/orçamento/duplicidade testados |
| 8 | Automações | 7 | Simulação sem envio; sem loop; idempotente |
| 9 | Inbox | 4 | Janela de 24 h; humano pausa robô |
| 10 | IA opcional | 9 | Desligada por padrão; limite de consumo |
| 11 | Conectores ERP/SGA | 5, 8 | Ingestão por API; SGA só com fixtures |
| 12 | API v1 + webhooks de saída | 5, 7 | Escopos, revogação, rate limit, HMAC |
| 13 | Dashboard e telas | todos | Navegador sem erro em banco descartável |
| 14 | Documentação operacional | todos | Guias, rollback, pendências |

## 5. Checklist

- [x] 1 Schema
- [x] 2 Base de segurança e envio
- [x] 3 Embedded Signup
- [x] 4 Webhooks
- [x] 5 Contatos
- [x] 6 Templates
- [x] 7 Segmentos e campanhas
- [x] 8 Automações
- [x] 9 Inbox
- [x] 10 IA
- [x] 11 Conectores
- [x] 12 API externa
- [x] 13 Telas
- [x] 14 Documentação

Marcado = implementado e testado em ambiente simulado; **não** homologado na Meta/SGA/ERP ([PENDENCIAS.md](PENDENCIAS.md)).
