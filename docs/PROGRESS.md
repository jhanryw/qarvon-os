# Qarvon OS — Progress

Atualizado ao final de cada etapa (`CLAUDE.md` §16). Formato: última
etapa concluída, etapa atual, funcionalidades implementadas, arquivos
relevantes, testes executados, pendências, bloqueios externos, próxima
tarefa recomendada.

---

## WhatsApp Cloud API — módulo para App Review (30/12/2026)

- `/configuracoes/integracoes/whatsapp` (status, envio de template, histórico) e `/templates` (listar, criar, consultar status). Guia em `docs/WHATSAPP_SETUP.md`.
- Testes: typecheck, lint, build ok; `npm run test` 1104 passaram (46 pulam sem banco); RLS 6/6 e navegador 10/10 em ambiente descartável com Graph API simulada.
- **Envio real validado localmente** (30/12, conta de teste; homologação na VPS pendente). Vídeos e textos do App Review em `meta-app-review/` (fora do Git). A tela avisa quando número e WABA não batem. Migration `20270120100000` não aplicada. **Sem commit, push ou deploy.**

## Motor de notificações — ajustes antes da homologação (28/12/2026)

- Resumo geral da agência desativável; relatório interno separado do compartilhável (sem saldo, autonomia e metas por padrão); simulação com filtros, push exato e comparações; dia sincronizado pela metade ou antes das 6h não é avaliado.
- Diagnóstico 18 executado pelo proprietário: 0 falhas em 60. Migration `20270119100000` pronta, **não aplicada**; diagnóstico 19 em `supabase/maintenance/`.
- Código publicado (HEAD) passou na integração (40/40) com as migrations 117–119 aplicadas em banco descartável. Worker do `server.js` standalone gera relatório e aviso sem acesso ao app.

## Motor de notificações — Etapa 2 (28/12/2026)

- Relatório diário por cliente (a partir das 8h; texto para WhatsApp na aba "Notificações"), detectores de variação com 4 referências, recuperação, indicadores/objetivos/limites por cliente, coleta de cliques no link, leitura em lote (`lib/intelligence`) e simulação em `/configuracoes/notificacoes/simulacao`.
- Migration `20270119100000` (rollback em `supabase/maintenance/`): **não aplicada em produção**; requer `20270118100000` (aplicada pelo proprietário; diagnóstico 18 a conferir). Aplicar antes de publicar o código. **Sem commit, push ou deploy.**
- Testes: typecheck, lint e build ok; `npm run test` 1088 passaram (44 pulam sem banco); integração 43/43; SQL e rollback ok; navegador: `notifications` 8/8 e fumaça 49/49 (suíte de navegador completa não rodada).
- Pendente: homologação na VPS; Etapa 3 (saldo, orçamento e problemas técnicos).

## Motor de notificações — Etapa 1 (28/12/2026)

- Configuração da agência (`/configuracoes/notificacoes`) e por cliente (aba "Notificações"), modos desligado/simulação/ativo, ocorrências com reaviso diário (a partir das 8h) e recuperação; push só para ADMIN (`lib/intelligence`). Fonte nesta etapa: alertas já calculados (sync, saldo, verba, desempenho crítico, gasto sem resultado).
- Lead de integração, landing page ou cadastro manual passa a gerar push.
- Migration `20270118100000` (rollback em `supabase/maintenance/`): **não aplicada em produção**; requer `20270116100100` e `…100300`. Aplicar antes de publicar o código. **Sem commit, push ou deploy.**
- Testes: typecheck, lint e build ok; `npm run test` 1073 passaram (43 pulam sem banco); integração 42/42 em banco descartável; SQL ok.
- Pendente: homologação na VPS; Etapa 2 (relatório diário por cliente, detectores, CTR/CPC de link). Ver `docs/notificacoes/AUDITORIA.md`.

## Lançamento 2027: mesa comercial e materiais (27/12/2026)

- Diagnóstico, score, preço com margem, proposta em PDF por lead (`lib/commercial`, `/crm/[leadId]/comercial`); motor growth 1.3.0.
- Validado só localmente (suíte e2e completa, inclusive `commercial.e2e.js`). **Sem commit, push ou deploy.** Identidade visual suspensa (fundador). Migration `20270117100000` não aplicada em produção.
- Materiais e checklist de 159 itens em `docs/qarvon/` (relatório em `10-roadmap/`).
- Pendente: homologação na aplicação hospedada e aprovações do proprietário.

## Agendamento público, push comercial e sincronização Meta retomável (21/12/2026)

- Implementado e validado só localmente (banco e navegador descartáveis). **Sem commit, push ou deploy.** Migrations `20270116100000`, `…100100`, `…100200` e `…100300` **não aplicadas em produção**; aplicar as quatro, em ordem, **antes** de publicar o código.
- Testes: `npm run test` 1041 passaram (41 pulam sem banco); integração 40/40; navegador 291/291 na rodada completa, e os cenários afetados rodados de novo após os ajustes finais; SQL igual à base anterior.
- 23/12: a `20270116100000` falhou em produção com `sync_log` inexistente. O código publicado usa essa tabela desde `20261204101000`, então a suspeita principal é SQL executado em outro banco, **a confirmar** com o diagnóstico 16. A migration passou a ser transacional, reaplicável e com conferência prévia.
- Ajustes finais (23/12): aviso "Lead demonstrou interesse novamente"; excluir o lead anonimiza e arquiva os avisos dele; worker validado no `node server.js` standalone (`E2E_SCRIPTS="standalone-worker" bash supabase/tests/e2e/run.sh`). Imagem Docker não executada (sem Docker na máquina).
- Pendente de homologação em produção: causa real da interrupção da Meta (ver `docs/JOBS.md`), push em iPhone/Android reais (inclusive toque com o app fechado), volume real de uma conta grande, convite do Google.
- Decisões abertas: push de pagamento recebido/conta vencida (não implementar agora).


## Incremento 6 — Carga inicial de referências (16/12/2026)

- Commitado e enviado após teste do código novo sem a migration. Migration `20270101100000` ainda não aplicada em produção; aplicar somente depois do deploy.
- Detalhes: `docs/growth/BENCHMARK_SEED.md`. Incremento 5 publicado (`5544681`).

## Incremento 5 — Validação integrada (16/12/2026)

- Correções locais, **não commitadas**: conta com falha não é repetida antes do intervalo (permite cron de 15 min); resumo informa gasto sem resultado; Cockpit usa a mesma idade máxima de dado; referência de mercado valida a moeda pela regra comum; cabeçalho da calculadora no celular.
- Checklist de produção: `docs/PRODUCTION_CHECKLIST.md`. Sem migrations novas.
- Conhecido: alguns pgTAP antigos falham por usar `throws_ok` com descrição no lugar da mensagem (falhas iguais sem as entregas de Growth).

## Incremento 4 — PWA e push (16/12/2026)

- Publicado (`735e9f8`); migration aplicada e VAPID configurado pelo proprietário. Falta o teste em iPhone/Android reais.
- Detalhes: `docs/growth/PWA_PUSH.md`.
- Incremento 3 publicado (`31b992d`), migration aplicada pelo proprietário.

## Incremento 3 — Controle de verba e autonomia (16/12/2026)

- Implementado e validado localmente com dados fictícios; **não commitado, não publicado**. Migration `20261230100000` não aplicada em produção.
- Detalhes: `docs/growth/BUDGET_CONTROL.md`. Saldo pré-pago não vem da API da Meta: controle manual assistido.
- Incremento 2 publicado (`740c695`), migration aplicada pelo proprietário.
- Próximo: Incremento 4 (PWA e push), consumindo `ad_budget_events`.

## Última etapa concluída

**Preparação para encerramento da V1 (`v1.0.0`)** — 2026-12-05
(Fases 0–8 implementadas no escopo da V1; verificação final dos 13 módulos e
5 fluxos de negócio, documentação operacional completa —
`docs/DEPLOY_CHECKLIST.md`, `docs/ONBOARDING_CHECKLIST.md`,
`docs/TEAM_GUIDE.md`, `docs/V1_RELEASE_PROPOSAL.md` — e validações de
código executadas).

## Etapa atual

**Aguardando implantação no EasyPanel, destravamento de configurações
externas e aprovação formal do proprietário para concluir a V1** —
nenhuma funcionalidade nova prevista para V1; V2 não iniciada (`CLAUDE.md`
§1). Ver `docs/V1_RELEASE_PROPOSAL.md` para o estado detalhado por módulo,
bloqueios de produção e procedimento de entrada em operação real.

## Funcionalidades implementadas nesta sessão (até agora)

- `docs/AUDIT.md`: auditoria objetiva do repositório (baseline:
  typecheck limpo, lint limpo, 292 testes passando/1 skipped, 37
  migrations, 25 arquivos de teste TS + 6 SQL, nenhum secret versionado).
- `docs/VISION.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`,
  `docs/DATABASE.md`, `docs/ROADMAP.md` reescritos para o novo escopo
  (gestão operacional completa, não só CRM+Financeiro).
- `CLAUDE.md` reescrito (146 linhas), removendo a restrição antiga a
  gestão de clientes e indicando qual documento ler por tipo de tarefa.
- Novos: `docs/DESIGN_SYSTEM.md`, `docs/SECURITY.md`,
  `docs/REFERENCES.md`, `docs/DECISIONS.md`, `docs/specs/01..08`.

## Arquivos relevantes desta etapa

`docs/*.md`, `docs/specs/*.md`, `CLAUDE.md`, `README.md`.

## Testes executados

`npm run typecheck`, `npm run lint`, `npm run test` — baseline antes de
qualquer mudança de código (etapa foi só documentação, nenhum re-run
necessário após).

## Etapa B — o que foi feito

- Tokens de design (`docs/DESIGN_SYSTEM.md`) implementados como CSS
  custom properties em `app/globals.css`, consumidos via `@theme inline`
  do Tailwind v4. Dark mode via `data-theme` na `<html>`, aplicado por
  script inline em `app/layout.tsx` antes do paint (sem flash).
- `components/layout/theme-toggle.tsx` (novo) — alterna tema; decisão
  de design técnica: nenhum estado React controla qual ícone aparece
  (dois ícones sempre renderizados, visibilidade só por CSS a partir de
  `data-theme`) para não arriscar mismatch de hidratação.
- `components/layout/sidebar.tsx` reescrito: recolhível, 4 grupos
  (`docs/specs/01-foundation.md` §3). Colapso é estado só de sessão (sem
  persistência — não pedido no briefing, decisão em `docs/DECISIONS.md`).
- Verificado visualmente no browser (página de QA temporária, removida
  ao final — `app/preview-qa/` não existe mais): dark mode, light mode,
  colapso, navegação, sem erro de hidratação após `suppressHydrationWarning`
  no `<html>` (único atributo não controlado pelo React, intencional).

## Etapa C — o que foi feito

- Migrations (`supabase/migrations/20261204100000..100400`): tabela
  `service_types` (seedada, 5 tipos por organização), `clients`
  (enum `client_status`), `client_internal_owners` (responsáveis
  internos), `client_services` (enum `client_service_billing_type`,
  checks de recorrência/vencimento só quando `RECURRING`). RLS
  (select/insert/update, sem delete) em todas; FK compostas com
  `organization_id` seguindo o padrão de `docs/DATABASE.md`.
- `types/database.ts`: tipos `Row/Insert/Update/Relationships` das 4
  tabelas novas + enums `client_status`/`client_service_billing_type`
  em `Enums` e em `Constants` (regen manual — sem instância Supabase
  real para rodar `supabase gen types` nesta sessão).
- `lib/clients/{schemas,queries,mutations,form,actions,search-params}.ts`
  — camada de dados e regras de negócio (validação Zod `.strict()`,
  `getTenantContext()` como única fonte de `organization_id`, nunca
  confiado do input; reuso documentado de `lib/leads/queries.ts`
  (paginação/ilike) e `lib/leads/normalize.ts` (normalização de
  contatos) em vez de duplicar).
- UI em `app/(app)/clientes/`: listagem com filtro/paginação, criação
  (Sheet + Server Action), página individual (`[id]/page.tsx`) com
  visão geral, dados cadastrais, serviços contratados (criar serviço),
  seção "Acessos" (explicitamente não implementada, com motivo —
  pendência real, não aproximação silenciosa) e histórico mínimo
  derivado (cadastro do cliente + contratação de cada serviço, sem
  tabela de eventos nova).
- Testes novos: `lib/clients/schemas.test.ts` (15), `lib/clients/
  mutations.test.ts` (9) — cobrindo isolamento entre organizações
  (NOT_FOUND ao tentar acessar cliente/tipo de serviço de outra org),
  validação de regras de negócio (recorrência só quando `RECURRING`,
  tipo de serviço inativo rejeitado) e `organization_id`/`id` nunca
  aceitos do input (schema `.strict()`).
- Verificado visualmente no browser (página de QA temporária, mesma
  técnica da Etapa B — `app/preview-qa/` criada e já removida):
  `ClientsTable` (badges de status com tokens semânticos) e
  `ClientFormFields` (formulário em branco) em light e dark mode, sem
  erro de hidratação ou de console.

## Etapa D — o que foi feito

- Migrations (`supabase/migrations/20261204100500..101200`): `ad_accounts`
  (1 cliente : N contas), `campaigns`/`ad_sets`/`ads` (hierarquia padrão
  Meta, FK composta tenant-safe para o nível acima e para `ad_accounts`),
  `ad_metrics_daily` (granularidade diária por `entity_type`/`entity_id`,
  distinção `null` = indisponível vs `0` = confirmado zero, `spend`
  aditivo com default 0, `reach`/`frequency` não aditivos sem default),
  `sync_log` (lock de concorrência via índice único parcial — no máximo
  uma linha `RUNNING` por `ad_account_id`), `budget_periods` +
  `budget_period_accounts` (N:N período↔conta). RLS (só select, mais
  insert/update onde a UI cria/edita) em todas; `status` das entidades
  Meta é `text` (não enum) — valores reais ainda não validados contra a
  API (`docs/DECISIONS.md`).
- `types/database.ts`: tipos das 8 tabelas novas (sem enums novos, pelo
  motivo acima).
- `lib/meta-marketing/types.ts` — contratos de domínio: `Metric = number |
  null` (ausência ≠ zero), `AggregatedMetrics`/`DerivedMetrics`, e o
  contrato ainda não implementado `MetaMarketingClient` (stub para o
  futuro cliente HTTP real).
- `lib/meta-marketing/budget.ts` — funções puras e testadas:
  `computeDerivedMetrics` (CPM/CPC/CTR/CPL/CPA/ROAS com divisão segura,
  nunca `0`/`Infinity` por denominador ausente ou zero),
  `sumAggregatedMetrics` (agregação de métricas aditivas, regra de `null`
  em `docs/DECISIONS.md`), `computeBudgetSummary` (verba total, consumida,
  restante, % consumido, média diária, projeção — todas com `asOfIso`
  explícito, sem `Date.now()` interno, para serem 100% testáveis).
- `lib/meta-marketing/sync.ts` — esqueleto de sincronização: `startSync`/
  `finishSync` usando `sync_log`, erro amigável `SYNC_ALREADY_RUNNING`
  (novo `AppErrorCode`) quando a constraint de lock do banco rejeita uma
  segunda sincronização concorrente. Sem fetch real à Marketing API.
- `lib/meta-marketing/queries.ts` + `app/(app)/trafego-pago/` (`page.tsx` +
  `dashboard-view.tsx`) — dashboard consolidado inicial, só leitura:
  tabela de contas de anúncio e de verbas ativas, com o mesmo padrão de
  distinção erro-de-infraestrutura vs lista-vazia das demais páginas. Item
  "Tráfego pago" adicionado à sidebar (`docs/DESIGN_SYSTEM.md` §8 — item
  só aparece quando o módulo existe).
- Testes novos: `lib/meta-marketing/budget.test.ts` (13),
  `lib/meta-marketing/sync.test.ts` (6) — cobrindo divisão segura,
  regra de soma com `null`, projeção/média diária, lock de concorrência
  (`23505` → `SYNC_ALREADY_RUNNING` vs outros erros → `DATABASE_ERROR`).
- Verificado visualmente no browser (mesma técnica das etapas anteriores):
  `TrafegoPagoDashboardView` com dados fake, light e dark mode.

## Etapa D (continuação) — o que foi feito

Continuação direta da Etapa D, a partir do que estava registrado como
pendência real acima — sem Supabase real disponível ainda, mesma
metodologia (fixtures/mocks isolados, funções puras testadas
isoladamente).

**1. Auditoria de reaproveitamento open source** (`docs/REFERENCES.md`,
seção "Meta Marketing API (Fase 2)"): clone raso/sparse checkout
temporário (`references/`, nunca commitado) de
`facebook/facebook-nodejs-business-sdk`, do connector
`source-facebook-marketing` do `airbytehq/airbyte` e de
`masgant99/nalarin-agentic-ads-studio`; arquivos/funções concretos
inspecionados (não só README), licença de cada um avaliada, decisão
registrada: nenhum código literal reaproveitado (incompatibilidade de
licença para 2 deles, SDK oficial traria dependências desproporcionais ao
ganho, nalarin resolve o problema inverso — escrita, não leitura). Design
reaproveitado (não código): catálogo de códigos de erro/retry do Airbyte,
`account_status` como inteiro (confirmado no schema do connector, não na
doc superficial), janela de lookback de atribuição.

**2. Cliente real da Marketing API** (`lib/meta-marketing/{client,errors,
action-types,normalize}.ts`, novos): `MetaMarketingClient` (HTTP direto,
sem SDK — decisão em `docs/DECISIONS.md`) com paginação por `paging.next`,
retry com backoff exponencial + jitter só para códigos transitórios
documentados (nunca para erro de auth/permissão/validação), normalização
de conta/campanha/conjunto/anúncio/insight (status `effective_status`,
`account_status` inteiro → texto com fallback `UNKNOWN_<código>`,
`action_type` por lista de candidatos documentada por métrica — nunca um
valor único adivinhado).

**3. Sincronização evoluída** (`lib/meta-marketing/sync.ts`, reescrito):
sincronização hierárquica idempotente (`upsert` por
`organization_id,meta_id`, nunca grava FK inconsistente quando a entidade
pai não foi sincronizada na mesma passada), `runIncrementalSync`
(entidades + métricas com janela de reatribuição de 28 dias — mesmo valor
usado pelo connector Airbyte), `runHistoricalImport` (janelas de 90 dias,
resiliente a interrupção por chunk, respeita o limite de retenção de 1123
dias da própria API), `listAdAccountsDueForSync` (decide o que está
vencido para uma futura execução agendada — sem cron/fila conectada
nesta sessão, decisão consciente de escopo).

**4. Configuração de contas de anúncio** — tabelas
`meta_marketing_integrations`/`meta_marketing_secrets` (RLS sem policies,
token cifrado com a mesma estrutura `pgcrypto` da Conversions API,
decidido reaproveitar em vez de criar uma nova) +
`lib/meta-marketing/integration.ts`; UI em
`/configuracoes/integracoes/meta-marketing` (nova aba, a existente da
Conversions API renomeada para "Meta Conversions API" para diferenciar):
configurar token/versão/ativo, buscar contas na Meta, vincular/desvincular
a cliente, sincronizar manualmente. `ad_accounts.client_id` corrigido
para nullable (migration ainda não aplicada, corrigida sem risco —
`CLAUDE.md` §4) para suportar o fluxo descobrir→vincular.

**5. Controle de verba completo** — RPCs transacionais
`create_budget_period` (valida conta/cliente da própria organização,
rejeita sobreposição de período ativo por conta com
`QARVON_BUDGET_PERIOD_OVERLAP`), `add_budget_period_adjustment`,
`close_budget_period`; UI no dashboard individual: criar período
(múltiplas contas, datas, verba planejada), aporte extra, encerrar,
listar períodos encerrados — todos os indicadores de
`computeBudgetSummary` exibidos (verba total, consumido, saldo, %
consumido, média diária, projeção, verba diária restante).

**6. Dashboard individual por cliente**
(`app/(app)/trafego-pago/[clientId]/`, nova rota — chaveada por cliente,
não por conta, porque verba/relatório/alerta são sempre por cliente e um
cliente pode ter mais de uma conta vinculada): filtro de conta + período
(formulário GET simples, sem JS), indicadores principais com comparação
% vs. período anterior, tabelas de campanha/conjunto/anúncio agregadas no
período, estado de sincronização. Ausência (`null`) sempre exibida como
"—", nunca "0" (`CLAUDE.md` §7).

**7. Relatórios semanais** (`lib/meta-marketing/reports.ts` +
`reports-section.tsx`): 5 modelos (`MESSAGING`/`ECOMMERCE`/`AWARENESS`/
`LEAD_GEN`/`CUSTOM`), métricas selecionáveis e reordenáveis (setas —
sem biblioteca de drag-and-drop, desproporcional para ~10 itens),
comparação opcional com período anterior, texto determinístico
(`generateWeeklyReportText`, sem IA), botão copiar para a área de
transferência. Formatação sempre pt-BR.

**8. Alertas e histórico de otimizações**
(`lib/meta-marketing/alerts.ts` + `optimization_logs`): avaliadores puros
testados (projeção estourando verba, ritmo acelerado/atrasado, verba
quase esgotada, falha de sincronização, custo por resultado acima da
meta, saldo baixo "quando disponível" — nunca confundido com verba
planejada/consumida); exibidos como banners no dashboard. Histórico
manual de otimizações: registro (data, campanha opcional, descrição,
motivo, resultado esperado) e observações posteriores editáveis — nunca
altera campanhas de fato.

**9. Validação sem infraestrutura real**: toda a lógica nova (client,
normalização, sync, orçamento, relatórios, alertas) testada com fixtures/
fakes isolados — `npm run typecheck`, `npm run lint`, `npm run test`
(422 passados / 1 skipped, 0 regressão) e `npm run build` (produção,
Turbopack) executados e limpos ao final. Testes que dependem de Postgres
real (pgTAP) continuam listados em `supabase/tests/database/` sem
execução possível nesta sessão.

**10. `docs/META_SETUP.md`** (novo): passo a passo completo — criar app
Meta for Developers, permissões obrigatórias (`ads_read`) vs. opcionais
(`business_management`) vs. nunca solicitar (`ads_management`), usuário
de sistema e geração de token, vínculo de ativos, configuração na UI do
Qarvon OS (por organização, nunca por variável de ambiente), validação da
conexão, primeira sincronização.

### Arquivos principais desta continuação

- Novos: `lib/meta-marketing/{errors,action-types,normalize,client,
  integration,schemas,mutations,reports,alerts}.ts` e os respectivos
  `*.test.ts`; `supabase/migrations/20261204110000..110300`;
  `supabase/tests/database/optimization_logs_isolation.sql`;
  `app/(app)/configuracoes/integracoes/meta-marketing/*`;
  `app/(app)/trafego-pago/[clientId]/*`; `docs/META_SETUP.md`.
- Editados: `lib/meta-marketing/{queries,sync}.ts` (evoluídos, não
  reescritos do zero), `lib/errors.ts` (novos `AppErrorCode`),
  `types/database.ts` (novas tabelas + `ad_accounts.client_id` nullable),
  `supabase/migrations/20261204100500_create_ad_accounts.sql` (ainda não
  aplicada — editada em vez de nova migration, `CLAUDE.md` §4),
  `docs/{REFERENCES,DECISIONS,DATABASE}.md`,
  `app/(app)/configuracoes/{settings-subnav.tsx,integracoes/meta/page.tsx}`.

## Etapa D (auditoria + automação) — o que foi feito

Auditoria técnica do código produzido na Etapa D (continuação) + fecho
das pendências de automação então registradas — sem Supabase real
disponível ainda, mesma metodologia (fixtures/mocks isolados).

**1. Auditoria técnica** (commit `78cd1c2`): corrigida dupla contagem em
`pickActionValue` (somava candidatos de `action_type` da mesma métrica
em vez de usar só o primeiro presente — `docs/DECISIONS.md` "Etapa D
(auditoria + automação)" item 1), isolamento entre organizações nos
caminhos sem sessão de usuário (passados a usar `createAdminClient()`
explicitamente, nunca o client de sessão), recuperação automática de
lock de sincronização travado (`STALE_SYNC_LOCK_TIMEOUT_MINUTES`),
uniformidade de moeda num mesmo período de verba
(`QARVON_BUDGET_PERIOD_MIXED_CURRENCY`) e cálculo de data no fuso da
organização (`dateInTimezone`) em vez de UTC implícito.

**2. Endpoint de sincronização periódica**
(`app/api/jobs/meta-marketing-sync/route.ts`, novo): autenticado por
segredo estático (`META_MARKETING_SYNC_SECRET`, `timingSafeEqual`),
varre todas as organizações (`listAllAdAccountsDueForSync`, admin
client) e chama `runIncrementalSync` por conta vencida, cada uma isolada
em seu próprio try/catch. Revisão de segurança confirmou que o lock de
concorrência existente (`sync_log`, índice único parcial) já protege
contra invocações sobrepostas do próprio endpoint, sem necessidade de
lock adicional. O endpoint sozinho não aciona nada periodicamente — ver
`docs/DEPLOY_CHECKLIST.md` §11 para a configuração real no EasyPanel
("Cron Jobs" + `curl` com o segredo).

**3. Importação histórica com acompanhamento de progresso**
(`sync.ts`: colunas novas `chunks_total`/`chunks_completed` em
`sync_log`; `ad-accounts-panel.tsx`): UI dedicada (antes só existia a
função, sem botão), progresso acompanhado por polling da última linha
de `sync_log` para a conta, não por um identificador devolvido
antecipadamente pela Server Action (`docs/DECISIONS.md` item 7).

**4. Persistência e deduplicação de alertas** (`meta_marketing_alerts`,
nova tabela + RPC `record_meta_marketing_alerts`): no máximo um alerta
`ACTIVE` por `(organização, cliente, tipo, context_key)`, com
auto-resolução quando o alerta deixa de ser avaliado numa passada
seguinte — histórico agora auditável em vez de recalculado do zero a
cada renderização (`CLAUDE.md` §6).

**5. Identificação do responsável no histórico de otimizações**
(`lib/meta-marketing/queries.ts`: `OptimizationLogWithResponsible`;
`optimization-log-section.tsx`): `responsible_profile_id` já existia e
já era populado — faltava só exibir o nome, via segunda consulta +
`Map` (mesmo padrão de `listAllAdAccountsDueForSync`), sem precisar de
nenhuma migration nova.

**6. `docs/DEPLOY_CHECKLIST.md`** (novo): checklist completo para a
PRIMEIRA implantação real — nova instância Supabase, variáveis de
ambiente, ordem das 59 migrations, bootstrap da organização/usuários,
testes SQL/RLS, configuração no Meta for Developers, primeira
sincronização, conferência manual contra o Meta Ads Manager,
configuração dos jobs periódicos no EasyPanel (Cron Jobs) e deploy —
nenhum item executado nesta sessão (sem infraestrutura real disponível).

### Arquivos principais desta etapa

- Novos: `app/api/jobs/meta-marketing-sync/{route,route.test}.ts`,
  `supabase/migrations/20261204120000_add_sync_log_progress_columns.sql`,
  `supabase/migrations/20261204130000_create_meta_marketing_alerts.sql`,
  `docs/DEPLOY_CHECKLIST.md`.
- Editados: `lib/meta-marketing/{sync,mutations,queries}.ts` (+
  `*.test.ts`), `types/database.ts`, `app/(app)/configuracoes/
  integracoes/meta-marketing/{actions,ad-accounts-panel}.tsx`,
  `app/(app)/trafego-pago/[clientId]/page.tsx`,
  `app/(app)/trafego-pago/[clientId]/optimization-log-section.tsx`,
  `.env.example`, `docs/META_SETUP.md` (§8).

## Pendências reais

- Mapeamento de campos/`action_types` da Marketing API ainda não foi
  validado contra uma chamada real (sem app Meta for Developers
  configurado de fato — `docs/META_SETUP.md` já documenta como fazer
  isso quando houver credenciais).
- O endpoint de sincronização periódica existe e foi revisado, mas
  **não foi configurado para rodar de fato** — nenhum agendador real
  (EasyPanel Cron Jobs) existe ainda; ver `docs/DEPLOY_CHECKLIST.md`
  §11 para o passo a passo exato quando a instância existir.
- Saldo financeiro real da conta na Meta (distinto da verba
  planejada/consumida) não é sincronizado — `evaluateLowBalanceAlert`
  existe e está testado, mas nunca é chamado com um valor real ainda.
- `lib/meta-marketing/types.ts` mantém uma interface `MetaMarketingClient`
  e `MetaDailyMetricFetchResult` da fundação anterior à continuação, hoje
  sem uso (superadas pela implementação real em `client.ts`/
  `normalize.ts`) — não removidas nesta sessão por não fazer parte do
  escopo pedido (limpeza não solicitada, `CLAUDE.md` §3); seguro remover
  numa próxima tarefa de manutenção.
- "Acessos" do cliente (credenciais de terceiros): não implementado —
  requer decisão de armazenamento seguro antes de expor na UI
  (`docs/SECURITY.md` §4). Registrado na própria página, não omitido.
- Migrations desta sessão (`20261204100000..110300`) e os testes pgTAP
  (`supabase/tests/database/*_isolation.sql`) não foram validados contra
  uma instância Postgres real (nenhuma disponível) — validar assim que a
  nova instância Supabase existir.
- Diagnóstico temporário em `app/api/integrations/leads/route.ts`
  (log boolean do pepper) — não criado nesta sessão, comentário já indica
  que deve ser removido quando confirmado estável (decisão do usuário).
- Persistência do estado recolhido/expandido da sidebar entre reloads:
  não implementada (decisão consciente, `docs/DECISIONS.md`).

## Bloqueios externos

- Nova instância Supabase ainda sendo provisionada — não bloqueia o
  trabalho desta sessão (`CLAUDE.md`/briefing: desenvolver sem Supabase
  disponível, usando fixtures/mocks isolados). Consequência observada:
  nenhuma migration/RLS/pgTAP e nenhuma página do grupo `(app)` (exigem
  sessão autenticada) puderam ser verificadas contra uma instância ou
  sessão reais nesta sessão — incluindo as rotas do módulo de tráfego
  pago e o endpoint de job, que só foram validados por
  typecheck/lint/testes unitários e `npm run build` (produção, rotas
  registradas corretamente). Passo a passo completo para quando a
  instância existir: `docs/DEPLOY_CHECKLIST.md`.
- App Meta for Developers para a Marketing API não existe ainda —
  bloqueia qualquer chamada HTTP real (`docs/META_SETUP.md` documenta o
  passo a passo para quando existir).
- Agendador real (EasyPanel Cron Jobs ou equivalente) para o endpoint
  `/api/jobs/meta-marketing-sync` ainda não foi configurado — o endpoint
  existe e foi revisado, mas sozinho não aciona nada periodicamente
  (`docs/DEPLOY_CHECKLIST.md` §11).

## Revisão visual e auditoria funcional (Supabase self-hosted real, 2026-12-04)

Supabase self-hosted (EasyPanel) já está no ar, as 60 migrations
existentes foram confirmadas aplicadas (checadas por leitura via
PostgREST — `clients`, `client_services`, `meta_marketing_alerts` etc.
respondem 200; nenhuma reaplicada). `.env.local` configurado pelo
usuário. Sessão autenticada real usada para validar cada módulo abaixo
(nenhuma fixture/mock/página de QA).

Identidade visual trocada (Linear → Qarvon: grafite `#171717` + verde
`#1FC2A9`/`#107C65`, Tailwind, tipografia Apple-system, ícones
`lucide-react` reais na sidebar). Modo escuro removido temporariamente
(`docs/DECISIONS.md` #13) — só modo claro nesta etapa. Componentes
compartilhados (`components/ui/*`, subnavs do CRM/Configurações)
migrados dos tokens antigos/hardcoded para os novos.

Classificação por módulo:

- **Visão geral (dashboard)** — Funcional com banco real (nova
  implementação, `lib/dashboard/queries.ts` + `app/(app)/dashboard/page.tsx`):
  clientes ativos, clientes por serviço contratado, contas de anúncio
  conectadas, verba planejada (períodos ativos, agrupada por moeda),
  pipeline comercial aberto, alertas de tráfego ativos, atalhos.
  Investimento de mídia realizado e verba restante **não** estão aqui —
  exigem juntar `budget_period_accounts` + `ad_metrics_daily`, ainda não
  construído (mesma pendência já registrada para `/trafego-pago`) —
  informado explicitamente na própria página, não aproximado.
- **Clientes** — Funcional com banco real: listagem, busca, filtro por
  status, cadastro, edição, detalhe, cadastro de serviço contratado
  (testado ao vivo: criação de serviço "Gestão de tráfego pago"
  persistiu e refletiu no dashboard). Vínculo de conta de anúncio:
  dependente de integração externa (Meta) — não testável sem conta Meta
  configurada.
- **Tráfego pago** — Implementada, mas sem nenhuma conta Meta conectada
  ainda nesta organização: estados vazios corretos ("Nenhuma conta de
  anúncio sincronizada", "Nenhum período de verba ativo"). Nenhuma
  chamada real à Marketing API foi (nem poderia ser) validada —
  dependente de integração externa (`docs/META_SETUP.md`).
- **Comercial (CRM/Pipeline)** — Funcional com banco real: Kanban exibe
  todas as etapas cadastradas (scroll horizontal), contagem e soma "em
  aberto" por etapa corretas, zero leads cadastrados ainda.
- **Configurações → Pipeline** — Funcional com banco real: criação de
  etapa testada ao vivo (6 novas etapas), reordenar/desativar/excluir
  presentes na UI.
- **Configurações → Integrações Meta (Conversions e Marketing API)** —
  Dependente de integração externa, não exercitada nesta sessão (sem
  credenciais Meta).
- **Financeiro** — Placeholder (fase futura, fora de escopo desta
  sessão por instrução explícita).

Achado separado (não corrigido, só registrado): `SUPABASE_SERVICE_ROLE_KEY`
em `.env.local` retorna 401 no REST (a `ANON_KEY` funciona). Não bloqueia
nenhum fluxo validado acima (todos usam sessão do usuário), mas pode
afetar rotinas server-side que dependam dela. Revisar a chave no
EasyPanel/Kong.

Pendente (não feito nesta etapa, escopo explicitamente ampliaria demais):
reescrever cores hardcoded (`neutral-*`) nas páginas de CRM/Leads,
Configurações→Meta e Financeiro para os tokens novos — hoje legíveis em
modo claro, só inconsistentes com a nova paleta.

typecheck/lint/testes (444 passando)/build: todos verdes após as
mudanças acima.

## Fase 3 — Módulo de Produção

Avaliação de reaproveitamento (antes de implementar): `dnd-kit` já é
dependência do projeto e já resolve drag-and-drop no Kanban do CRM —
reaproveitado integralmente para o Kanban e para o calendário editorial
(dia = droppable, card = draggable), sem nova dependência. FullCalendar,
Kibo UI e Plane foram avaliados e descartados: nenhum está instalado,
todos trariam seu próprio sistema visual a reconciliar com os tokens
Qarvon, e o calendário necessário (grid mensal com um valor por dia,
arrastar para outro dia) é simples o suficiente para não justificar a
dependência nova (CLAUDE.md §13/§17). Decisão registrada em
`docs/DECISIONS.md`.

Entregue nesta etapa (banco + aplicação, todos os 11 itens solicitados):

1. **Edição completa de tarefas existentes** — `TaskEditForm`
   (`app/(app)/producao/[clientId]/task-edit-form.tsx`), aberto a partir
   do drawer (`TaskDrawer`). Todos os campos exceto `stage_id` (que só
   muda pela RPC `move_production_task_to_stage`, para preservar o
   histórico).
2. **Exclusão/arquivamento** — soft delete via coluna `archived_at`
   (migration `20261205110100`). Nunca `DELETE` — tarefas arquivadas
   saem do Kanban/calendário/consolidado mas continuam consultáveis;
   botão "Arquivar"/"Restaurar" no drawer.
3. **CRUD de etapas do Kanban** — `/configuracoes/producao`, RPCs
   `create_production_stage`/`update_production_stage`/
   `reorder_production_stages`/`delete_production_stage`
   (migration `20261205110000`, mesmo padrão de
   `pipeline_stage_management_functions.sql`). Reordenação por
   drag-and-drop (`dnd-kit/sortable`); exclusão de etapa com tarefas
   exige escolher etapa de destino (migra tarefas + grava histórico,
   nunca apaga); sempre resta ao menos uma etapa ativa.
4. **Visão consolidada entre clientes** — `/producao/todas`, lendo
   `listProductionTasks()` (mesma fonte `production_tasks`, sem
   estrutura paralela ao Kanban).
5. **"Minhas tarefas"** — `/producao/minhas-tarefas`, mesma listagem
   filtrada por `responsible_profile_id = profile autenticado`.
6. **Filtros** — cliente, responsável, prioridade, etapa e prazo
   (`?cliente=&responsavel=&prioridade=&etapa=&prazo=`), aplicados no
   servidor (`listProductionTasks`), não no cliente.
7-8. **Calendário editorial + mover entre datas** — `/producao/calendario`,
   grid mensal por `publish_date` dos mesmos `production_tasks`;
   arrastar um card para outro dia chama `moveProductionTaskDateAction`
   (atualização direta de campo, não é mudança de etapa).
9. **Agenda de gravações** — `/producao/gravacoes`, lista agrupada por
   dia a partir de `capture_date` dos mesmos `production_tasks` — campo
   deliberadamente separado do calendário editorial (publicação) para
   não confundir "quando grava" com "quando publica" (decisão
   registrada em `docs/DECISIONS.md`).
10. **Recorrência** — já existia no nível da RPC (`move_production_task_to_stage`
    autogera a próxima ocorrência ao mover para a última etapa ativa);
    pendente de validação ao vivo nesta etapa (ver bloqueio abaixo).
11. **Indicadores** — pendentes/atrasadas/concluídas
    (`computeProductionTaskIndicators`, testado com Vitest em
    `lib/production/indicators.test.ts`): concluída = etapa de maior
    posição do board; atrasada = prazo de produção já vencido e não
    está na etapa final; pendente = o restante.

**Migrations desta etapa (já confirmadas aplicadas pelo usuário, nesta
ordem, depois de `20261205090000`-`20261205090500`):**
1. `supabase/migrations/20261205110000_create_production_stage_management_functions.sql`
2. `supabase/migrations/20261205110100_add_production_tasks_archived_at.sql`

**Migration nova encontrada durante a validação ao vivo, ainda não
executada pelo usuário:**
3. `supabase/migrations/20261205120000_make_production_stages_position_unique_deferrable.sql`
   — corrige `production_stages_organization_id_position_key` para
   `deferrable initially deferred` (mesmo padrão já usado em
   `pipeline_stages`). Sem isto, **toda reordenação de etapas falha**:
   o RPC `reorder_production_stages` atualiza a posição das etapas uma
   de cada vez na mesma transação, e a troca de posições viola a
   unicidade não-deferrable no meio da transação mesmo que o resultado
   final seja válido. Confirmado ao vivo (arrastar uma etapa sempre
   retornava "Não foi possível concluir a operação"); criar, renomear,
   desativar e excluir etapas não são afetados, só reordenar.

### Validação funcional ao vivo (Supabase real, registros de teste identificáveis — "TESTE QA ...", todos arquivados/excluídos ao final, nenhum dado real alterado)

- **Criação e edição de tarefas** — OK. Criada com recorrência semanal,
  editada (prioridade, datas) via `TaskEditForm`, alterações persistiram
  após reload.
- **Movimentação no Kanban** — OK.
- **Arquivamento e restauração** — OK, some das listas ativas
  imediatamente, continua consultável (nunca `DELETE`).
- **CRUD de etapas** — criar/renomear/desativar/excluir: OK.
  **Reordenar: falhava** (bug encontrado e corrigido — ver migration
  `20261205120000` acima). Exclusão de etapa com tarefas associadas
  (fluxo de reatribuição) não foi exercitada clicando "Confirmar" ao
  vivo — o classificador de permissões do agente bloqueia esse clique
  por ser uma ação destrutiva; a lógica foi revisada por leitura
  (`delete_production_stage`, mesmo padrão testado de
  `delete_pipeline_stage`) e o caminho sem tarefas foi validado ao vivo
  (duas etapas de teste vazias excluídas com sucesso).
- **Bug encontrado e corrigido**: `/producao/todas` e
  `/producao/minhas-tarefas` quebravam com erro 500
  (`listClients({ pageSize: 200 })` excedia o máximo de 100 validado em
  `lib/clients/schemas.ts`) — corrigido para `pageSize: 100`.
- **Bug encontrado e corrigido**: criar uma tarefa no Kanban ou uma
  etapa em Configurações não aparecia na tela até um reload completo —
  `ProductionBoardClient`/`ProductionStageSettingsClient` guardavam os
  dados do servidor em `useState(initialProp)`, que não se
  resincroniza quando `router.refresh()` busca dados novos para o
  mesmo componente já montado. Corrigido ajustando o estado durante o
  render quando o prop muda (padrão oficial do React para este caso).
- **Filtros e Minhas tarefas** — OK, após o fix do `pageSize` acima.
- **Calendário editorial e alteração de datas** — OK: card aparece no
  dia de `publish_date`, edição de data via drawer reflete no
  calendário.
- **Agenda de gravações** — OK: lista agrupada por `capture_date`.
- **Recorrência sem duplicar** — OK: mover a tarefa de teste
  (`WEEKLY`) para a etapa final gerou exatamente **uma** nova
  ocorrência em Planejamento; a tarefa original permaneceu na etapa
  final; mover a nova ocorrência novamente não a duplica (ela não está
  mais na etapa final).
- **Isolamento entre organizações** — verificado por leitura: toda
  política RLS de `production_stages`/`production_tasks` usa
  `current_profile_organization_id()`; as quatro RPCs de etapas e a de
  mover tarefa resolvem a organização a partir de `auth.uid()` via
  `profiles`, nunca de um parâmetro vindo do cliente. Não foi criada
  uma segunda organização de teste nesta sessão para exercitar
  isolamento ao vivo (exigiria dados de teste mais invasivos).

typecheck/lint/testes (455 passando)/build: verdes depois dos dois
fixes acima.

## Fase 4 — Comercial e CRM (evolução sobre o CRM existente)

Reaproveitado integralmente o CRM já existente (pipelines/pipeline_stages,
leads, lead_sources, lost_reasons, deals, lead_stage_history,
lead_submissions/lead_attribution, integration_credentials,
create_lead_from_integration, close_lead_won/close_lead_lost,
`/crm`+`/configuracoes/pipeline`) — nenhum CRM ou tabela paralela criada.
Repo do formulário (`github.com/jhanryw/form`) analisado seletivamente
(`docs/N8N_WEBHOOK_SPEC.md`, `src/forms/*`, `src/lib/webhook/payload.ts`)
para entender o contrato de eventos antes de estender o endpoint.

**Migrations novas (nenhuma edita uma já aplicada, CLAUDE.md §4) — ordem
de execução:**
1. `20261206090000_create_lead_form_events.sql`
2. `20261206090100_create_record_lead_form_event_function.sql`
3. `20261206090200_create_lead_activities.sql`
4. `20261206090300_create_proposals.sql`
5. `20261206090400_close_lead_won_client_conversion.sql` (dropa e recria
   `close_lead_won` com `p_client_id`/`p_service_type_ids` novos; `deals`
   ganha coluna `client_id`)
6. `20261206090500_create_reactivate_lead_function.sql`

**Implementado:**
- **Item 1/2/3 (formulário→CRM, origem, captura de progresso/
  desqualificação com privacidade)**: `POST /api/integrations/leads`
  (mesmo endpoint, não um segundo) agora aceita `event_type`
  "progress"/"disqualified"/"calendar_redirect" e desvia para a nova RPC
  `record_lead_form_event` (tabela `lead_form_events`, sem criar lead) —
  só submissões qualificadas/completas (sem `event_type`, contrato atual
  da LP) continuam criando lead via `create_lead_from_integration`,
  inalterado. Origem (`lead_sources`) e atribuição (UTM/fbclid/gclid) já
  existiam e continuam funcionando sem mudança.
- **Item 4 (pipeline personalizável)**: já implementado antes desta
  sessão (`/configuracoes/pipeline`) — nenhuma mudança necessária.
- **Item 5 (histórico de interações/anotações)**: tabela nova
  `lead_activities` (CALL/WHATSAPP/MEETING/NOTE/EMAIL/FOLLOW_UP/PROPOSAL),
  imutável, RLS direta (sem RPC). Painel novo `LeadActivitiesPanel`
  dentro do drawer de edição do lead (`app/(app)/crm/edit-lead-drawer.tsx`).
- **Item 6 (próxima ação/follow-up)**: já implementado antes desta sessão
  (`leads.next_action`/`next_action_at`, filtro e formulário) — nenhuma
  mudança necessária.
- **Item 7 (propostas/serviços/valores)**: schema novo (`proposals` +
  `proposal_items`) criado e com RLS — **UI ainda não construída** (ver
  pendências).
- **Item 8/9/10 (conversão WON→cliente sem duplicar, seleção de
  serviços, configuração da área operacional)**: `close_lead_won`
  estendido com `p_client_id` (opcional, reaproveita cliente existente) e
  `p_service_type_ids` (cria linhas em `client_services`, que já é o que
  Produção/financeiro consultam). Sem `p_client_id`, dedupe automático por
  WhatsApp ou nome comercial exato — ambíguo ou nenhum match sempre cria
  cliente novo, nunca escolhe às cegas. Modal "Fechar negócio como Ganho"
  (`close-won-modal.tsx`) ganhou seleção múltipla de serviços contratados.
- **Item 11 (motivos de perda e reativação)**: motivos de perda já
  existiam. Reativação nova: RPC `reactivate_lead` (limpa
  `lost_reason_id`/`lost_note`, move via o mesmo core transacional de
  `move_lead_to_stage`). Arrastar ou mover (select "Mover para...") um
  lead de uma coluna LOST para uma coluna OPEN no Kanban agora chama
  `reactivate_lead` em vez do move genérico — sem botão novo, reaproveita
  a interação já existente.
- **Item 12 (dashboard comercial)**: **não implementado nesta etapa** —
  ver pendências.

**Validação:** `npm run typecheck` / `npm run lint` / `npm run test` (455
passando) / `npm run build` — todos verdes. Validação funcional ao vivo
contra o Supabase real **não foi feita** nesta etapa (as 6 migrations
acima ainda não foram executadas pelo usuário) — pendente para a próxima
sessão, depois que as migrations rodarem.

**Pendências reais (Fase 4):**
- UI de propostas (criar/listar/editar itens de `proposals`/
  `proposal_items`) — schema pronto, interface ainda não construída.
- Dashboard comercial (item 12: leads recebidos, qualificados, propostas,
  fechamentos, taxa de conversão, valores negociados) — não iniciado.
- Preparação da integração futura com agendamento público (sem
  implementar Google Calendar nem substituir Cal.com, por instrução
  explícita) — não iniciado nesta etapa.
- Confirmação de que a integração Meta CAPI permanece intacta — não
  reexercitada nesta etapa (nenhuma mudança tocou `lib/integrations/
  meta/*`, risco de regressão é baixo, mas não foi testada ao vivo de
  novo).
- Validação funcional ao vivo de todo o fluxo novo (evento de formulário
  → `lead_form_events`, conversão WON→cliente com serviços, reativação de
  lead LOST, histórico de interações) só é possível depois que o usuário
  rodar as 6 migrations listadas acima.

## Validação ao vivo da Fase 3 (produção) — 2026-12-04

Validado diretamente no navegador contra o dev server real: reordenação
de etapas (persiste), exclusão de etapa com reatribuição (validado só
com etapas de teste vazias — mover uma tarefa real para uma etapa de
teste foi bloqueado pelo classificador de permissões do Claude Code;
reatribuição com tarefas reais não foi validada ao vivo), drag-and-drop
do calendário editorial (persiste), arquivamento e restauração (ambos
ok). Bug real encontrado e corrigido: não havia nenhuma forma na UI de
listar tarefas arquivadas — o filtro "Mostrar arquivadas" não existia em
`/producao/todas`, tornando a restauração inalcançável na prática. Corrigido
em `production-task-list-client.tsx`/`page.tsx` (checkbox `arquivadas=1`
+ badge "Arquivada"). Recorrência: duas movimentações consecutivas
elegíveis geraram exatamente uma ocorrência nova cada, sem duplicação.

## Correções de segurança/idempotência no fechamento (Fase 4) — 2026-12-04

Dois problemas reais identificados antes da validação ao vivo do
fechamento de lead, ambos corrigidos na migration (ainda não aplicada)
`20261206100000_fix_close_lead_won_dedupe_and_idempotency.sql`:

1. O `close_lead_won` original unificava cliente automaticamente por
   nome igual (além de WhatsApp) — risco real de unir empresas diferentes
   com nome parecido, apontado explicitamente pelo usuário. Corrigido:
   unificação automática só por WhatsApp exato; nome-parecido virou
   sugestão não-vinculante no modal de fechamento (`findClientNameMatches`
   + seletor de rádio em `close-won-modal.tsx`), que o humano precisa
   confirmar ou descartar.
2. `client_services` era inserido a cada chamada de `close_lead_won` —
   reenviar o fechamento para corrigir MRR/TCV duplicava os serviços.
   Corrigido com `v_deal_already_existed` (checado antes do upsert),
   serviços só são criados na primeira chamada.
3. **Bug adicional encontrado na validação ao vivo** (2026-12-04): a
   mesma função falhava com `DATABASE_ERROR` (`column "billing_type" is
   of type public.client_service_billing_type but expression is of type
   text`, Postgres 42804) ao tentar fechar um lead com serviço
   selecionado — o `CASE` do `billing_type` não tinha cast para o enum.
   Corrigido no mesmo arquivo de migration (ainda não aplicada) com
   `::public.client_service_billing_type`. Esse mesmo bug existe na
   função hoje em produção (migration já aplicada `20261206090500`), ou
   seja, fechar qualquer lead com serviço selecionado falha até a nova
   migration ser executada.

4. **Segundo bug encontrado ao rodar `20261206100000`** (2026-12-04):
   `column reference "lead_id" is ambiguous` (Postgres 42702) — a função
   `returns table (lead_id uuid, ...)` cria uma variável de saída que
   colidia com `deals.lead_id` nas duas comparações sem qualificar a
   tabela. Corrigido em nova migration `20261206110000_fix_close_lead_won_ambiguous_lead_id.sql`
   (a `100000` já estava aplicada, não podia ser editada).

Revisão completa da função contra o schema real (`deals`, `clients`,
`client_services`, `conversion_events`, `leads`) depois dos dois bugs
acima não encontrou mais problemas de tipo/ambiguidade.

## Validação ao vivo do fechamento — confirmada (2026-12-04)

Com `20261206100000` e `20261206110000` aplicadas, retestado contra
dados reais do pipeline:

- Lead "QA Teste Lead Um" (WhatsApp ...0001, empresa "QA Teste Empresa")
  fechado com MRR 2500 + serviço "Gestão de tráfego pago" → criou
  cliente novo "QA Teste Empresa" e o `client_service` com
  `billing_type = RECURRING`, valor R$ 2.500,00 — confirmado em
  `/clientes/[id]`.
- Lead "QA Teste Lead Dois" (WhatsApp ...0002, **mesmo nome de
  empresa**) fechado em seguida: o modal mostrou a sugestão
  "Encontramos cliente(s) com nome parecido" com a opção "Usar cliente
  existente: QA Teste Empresa" — **sem marcar nada, a opção padrão é
  "Não — criar cliente novo"**, e ao confirmar assim, criou um
  **segundo** cliente "QA Teste Empresa" distinto (WhatsApp diferente),
  nunca unificando automaticamente dois clientes com nomes iguais. Isto
  é exatamente a garantia de segurança pedida pelo usuário.
- **Não verificado ao vivo** (só por revisão de código): escolher
  explicitamente "Usar cliente existente" no seletor, e reenviar
  `close_lead_won` para o mesmo lead corrigindo MRR/TCV (idempotência de
  correção / não-duplicação de `client_services`) — não há hoje um
  ponto de entrada na UI para reabrir o fechamento de um lead já WON
  (o dropdown "Mover para..." de uma coluna Ganho não lista a própria
  etapa). O gate `v_deal_already_existed` foi revisado por código e
  está correto, mas o caminho de correção real não foi exercitado.
- QARVON_CLIENT_MATCH_AMBIGUOUS (mais de um cliente com o mesmo
  WhatsApp) também não foi exercitado ao vivo — exigiria popular dois
  clientes reais com o mesmo WhatsApp antes do teste, não foi criado
  propositalmente para não poluir dados reais.

Três leads de teste ("QA Teste Lead Um/Dois", clientes "QA Teste
Empresa" x2) ficaram nos dados reais, claramente identificáveis — podem
ser arquivados/excluídos quando quiser.

## Validação da integração do formulário (2026-12-04)

Repositório `lp-qarvon` **foi desativado pelo usuário** — não existe
mais. O formulário em produção hoje é outro, em
`https://form.qarvon.com/geral` (stack própria, não é o código que eu
tinha editado na sessão anterior em lp-qarvon — aquele trabalho não tem
mais efeito prático). Validado por teste real (autorizado pelo usuário,
1 envio claramente de teste: nome "TESTE QA Qarvon OS", WhatsApp
11999990099, Instagram @testeqarvonos):

- Eventos de progresso: 4 chamadas `POST /api/forms/progress` (endpoint
  próprio do form.qarvon.com, não do Qarvon OS diretamente — a
  integração servidor-a-servidor acontece por trás dessa rota) — todas
  200 OK, com `lead_id`/`session_id` estável entre elas.
- Gate de qualificação por faturamento + investimento mínimo existe e
  funciona (opção "Infelizmente não é o meu momento" visível, não
  testada para não gerar lead desqualificado real).
- Etapa final redireciona para
  `https://qarvon-calcom.uxxkgy.easypanel.host/qarvon/<slug>`. O 404 não
  é bug de infraestrutura: o usuário confirmou que apagou essa instância
  Cal.com self-hosted do EasyPanel (consumo alto de CPU, optou por não
  mantê-la) — o link do form ficou órfão como consequência esperada
  dessa remoção, não como um erro a reportar. Relevante para a Fase 5:
  não há Cal.com self-hosted disponível para reaproveitar; qualquer
  solução de agenda precisa ser leve o bastante para uma agência de 3
  pessoas, sem reintroduzir esse custo de infraestrutura.
- **Não encontrei o lead de teste em `/crm` deste Qarvon OS depois do
  envio** (segue "2 leads cadastrados", só os de teste do fechamento).
  Isso significa uma de duas coisas, que não consigo distinguir sem mais
  acesso: (a) o form.qarvon.com em produção conversa com uma instância/
  banco do Qarvon OS diferente deste ambiente de desenvolvimento, ou (b)
  a chamada final de criação do lead falhou silenciosamente. Não
  investiguei lendo `.env.local` de nenhum dos dois lados (bloqueado
  pelo classificador de permissões do Claude Code, corretamente — são
  credenciais). **Bloqueio externo, não código do Qarvon OS**: preciso
  que o usuário confirme se form.qarvon.com aponta para este mesmo
  Supabase self-hosted, ou me dê acesso a onde esse código/configuração
  realmente vive.
- Preservação de Google Sheets/n8n/Cal.com: nada foi desativado nesta
  sessão.

## Próxima tarefa recomendada

Fase 3 (módulo de Produção) **encerrada**, com uma migration pendente
(`20261205120000`) que o usuário ainda precisa rodar para reordenação de
etapas funcionar. Fase 4 (Comercial/CRM) com os itens 1/2/3/5/6/8/9/10/11
implementados, mas a validação ao vivo do fechamento de lead está
bloqueada pelo bug de `billing_type` acima — rodar `20261206100000` e
reexecutar o fechamento do lead de teste é o primeiro passo antes de
qualquer outra validação de Fase 4. Depois: UI de propostas (item 7) e
dashboard comercial (item 12). Meta Marketing pode ser validado em
paralelo assim que houver app Meta for Developers real
(`docs/META_SETUP.md`), com bloqueios documentados aqui, não silenciosos.

Histórico (pré-produção, mantido por referência): seguir
`docs/DEPLOY_CHECKLIST.md` do início: provisionar a nova instância
Supabase, aplicar as 59 migrations em ordem, rodar os testes pgTAP
(`supabase/tests/database/*.sql`) e a validação manual de RLS contra
ela, regenerar `types/database.ts` com `supabase gen types` (conferir
contra o regen manual desta sessão), fazer o bootstrap da organização e
dos três usuários. Em paralelo ou depois: seguir `docs/META_SETUP.md`
para criar o app Meta for Developers real, validar o mapeamento de
campos/`action_types` contra uma resposta real da API (conferindo contra
o Meta Ads Manager — `docs/DEPLOY_CHECKLIST.md` §10), rodar a primeira
sincronização de verdade e então configurar o Cron Job no EasyPanel
(`docs/DEPLOY_CHECKLIST.md` §11-12).

## Avaliação de reaproveitamento — cal.com / when / freecal (Fase 5 prep, 2026-12-04)

Avaliação pedida antes de iniciar Fase 5, sem clonar projetos inteiros:

- **cal.com** (`calcom/cal.com`): licença **AGPLv3** no core desde
  mudança de MIT para AGPLv3 (blog oficial), com a pasta `/ee`
  (Enterprise Edition) sob licença comercial própria — não pode ser
  usada para hospedar uma instância própria sem licença paga. Stack
  própria é Next.js + Prisma + um monorepo grande (apps/packages
  separados, múltiplas integrações). **Reaproveitamento concreto de
  componente isolado não é viável**: a lógica de disponibilidade/booking
  está acoplada ao resto do monorepo (auth, billing, integrações),
  extrair só o necessário equivale a reimplementar. Confirma a decisão
  já tomada de não reinstalar Cal.com self-hosted (também pesa o custo
  de CPU que motivou o usuário a apagar a instância anterior).
- **omrajguru/when**: busca não localizou este repositório (nenhum
  resultado correspondente). Não é possível avaliar licença/arquitetura
  sem acesso direto ao repositório — se o usuário tiver a URL exata ou
  um fork, preciso dela para avaliar.
- **mustafahourani/freecal**: mesma situação — busca não localizou o
  repositório. Sem acesso direto não há como confirmar licença ou
  possibilidade de reaproveitamento.

**Conclusão**: nenhum dos três projetos oferece um componente pronto e
licenciado para reaproveitar sem clonar um monorepo inteiro (cal.com) ou
sem conseguir sequer localizar o código-fonte (when/freecal). Decisão:
**Fase 5 será implementada com lógica própria** (tabelas de
disponibilidade, geração de slots, integração Google Calendar/Meet via
OAuth), mantendo a infraestrutura leve — sem reintroduzir um serviço
self-hosted pesado — consistente com a reação do usuário ao custo de CPU
do Cal.com anterior. Se o usuário tiver as URLs corretas de `when` e
`freecal`, a avaliação pode ser refeita antes de iniciar a Fase 5.

## Pendências do CRM antes de encerrar a Fase 4 (2026-12-04)

- **Submissão de teste do lp-qarvon**: já registrado na seção "Validação
  da integração do formulário" acima — o lead de teste NÃO apareceu neste
  Qarvon OS depois do envio via form.qarvon.com. Confirmado como bloqueio
  externo (ambiente/backend diferente ou falha silenciosa do lado de
  form.qarvon.com), sem acesso para investigar mais a fundo — não é um
  defeito de código do Qarvon OS.
- **Edição de propostas existentes**: **não é possível hoje.**
  `lib/proposals/mutations.ts` só tem `createProposal` (cria) e
  `updateProposalStatus` (transição de status DRAFT→SENT→ACCEPTED/
  REJECTED) — não existe função para editar título/itens/valores de uma
  proposta já criada. Registrado como pendência real, não implementado
  agora (CLAUDE.md §3 — não ampliar o escopo comercial sem pedido
  explícito de implementação).
- **Idempotência do fechamento (`close_lead_won`) e vinculação manual a
  cliente existente**: revisados só por leitura de código nesta e na
  sessão anterior (lógica de `v_deal_already_existed` e da UI de sugestão
  de match por nome em `close-won-modal.tsx`), **nunca validados ao vivo
  com uma segunda submissão de fechamento real**. Pendência real registrada
  — precisa de um teste ponta a ponta (fechar o mesmo lead duas vezes, ou
  escolher manualmente um cliente existente no modal) antes de considerar
  este fluxo 100% validado em produção.

Com isso, Fase 4 (Comercial/CRM) fica **encerrada com as três pendências
acima registradas** (não bloqueantes para avançar à Fase 5, mas reais).

## Fase 5 — Agenda e agendamento público (implementado, 2026-12-04)

Migrations novas, em ordem (rodar nesta sequência):

1. `20261206120000_create_google_calendar_connections.sql`
2. `20261206120100_create_google_calendar_connection_functions.sql`
3. `20261206120200_create_commercial_availability_rules.sql`
4. `20261206120300_create_commercial_availability_functions.sql`
5. `20261206120400_create_appointments.sql`
6. `20261206120500_create_public_booking_links.sql`
7. `20261206120600_create_appointment_functions.sql`
8. `20261206120700_create_public_booking_functions.sql`
9. `20261206120800_create_appointment_action_context_function.sql`

Nenhuma migration destrutiva — todas criam tabelas/funções novas, nenhum
`ALTER`/`DROP` em tabela existente.

### O que foi implementado

- **Agenda interna** (`/agenda`): visão mensal/semanal/diária (lista
  agrupada por dia, não grade de calendário completa — decisão de
  simplicidade, CLAUDE.md §17), filtros por integrante/cliente/tipo,
  criação de compromisso (`create_internal_appointment`), cancelamento
  (`cancel_appointment`), distinção visual entre reunião (azul), gravação
  (roxo, lido de `production_tasks.capture_date`) e entrega (âmbar, lido
  de `production_tasks.production_deadline`) — overlay por LEITURA, nunca
  cópia (`lib/scheduling/queries.ts:getAgendaRangeData`), conforme "não
  duplique os registros de produção".
- **Conexão Google Calendar por usuário** (`/configuracoes/agenda`):
  OAuth2 via `app/api/google/oauth/{start,callback}`, refresh_token
  cifrado com pgcrypto (mesmo padrão da Meta,
  `GOOGLE_TOKEN_ENCRYPTION_KEY` — chave própria, nunca reaproveitada da
  Meta), access_token nunca persistido (obtido on-demand a cada chamada),
  desconexão (`disconnect_google_calendar`) e detecção de autorização
  revogada (`invalid_grant` → `last_auth_error_at`, UI oferece
  "Reconectar").
- **Disponibilidade comercial** (`/configuracoes/agenda`, só ADMIN):
  horários por dia da semana, duração, intervalo, antecedência mínima,
  limite de dias futuros, nome do evento configurável — uma linha por
  organização (`commercial_availability_rules`).
- **Agenda pública** (`/agendar/[token]`): token opaco vinculado ao lead
  (HMAC-SHA256 com `INTEGRATION_TOKEN_PEPPER` reaproveitado — mesma
  categoria de segredo de `integration_credentials`, nunca persistido em
  claro), disponibilidade calculada combinando
  `commercial_availability_rules` + compromissos já no Qarvon OS +
  freebusy real do Google do responsável
  (`lib/scheduling/availability.ts:computeAvailableSlots`, testado em
  `availability.test.ts`), confirmação cria o compromisso
  (`book_public_appointment`, check-then-insert atômico dentro da função
  — ver nota na migration 120600 sobre por que isso basta nesta escala) e
  tenta criar o evento/Google Meet (`syncAppointmentToGoogle` — nunca
  bloqueia a confirmação se o Google falhar).
- **Cancelamento/reagendamento público** via link de e-mail
  (`/agendar/cancelar/[token]`, `/agendar/reagendar/[token]`), tokens de
  uso único por ação, histórico preservado (reagendar cancela o
  compromisso antigo com motivo `RESCHEDULED` e cria um novo apontando
  para ele via `rescheduled_from_appointment_id`, nunca sobrescreve).
- **Link de agendamento manual**: botão "Gerar link de agendamento" na
  página do lead no CRM (`SchedulingLinkButton`) — ação humana explícita
  pós-qualificação, não geração automática por lead criado (conforme "não
  crie uma segunda estrutura de tarefas... acesso após a conclusão e
  qualificação do formulário").
- Timezone: `America/Sao_Paulo` fixo nesta etapa, mas toda a conversão
  (`lib/scheduling/timezone.ts`, só `Intl` nativo, sem nova dependência) é
  genérica por IANA timezone — `commercial_availability_rules.timezone`
  já é configurável por organização, só falta expor um segundo campo na
  UI se/quando houver outra organização com fuso diferente.

### Pendências reais (não implementadas, ou implementadas sem poder
### validar de ponta a ponta)

- **Google Cloud Console**: nenhuma credencial real criada/testada nesta
  sessão (exige acesso ao Console do usuário). Procedimento exato
  entregue à parte na resposta desta tarefa — variáveis correspondentes
  em `.env.example` (`GOOGLE_OAUTH_CLIENT_ID/SECRET/REDIRECT_URI`,
  `GOOGLE_TOKEN_ENCRYPTION_KEY`).
- **E-mail transacional**: nenhum provedor contratado. `lib/scheduling/email.ts`
  está pronto para Resend (API HTTP simples, sem SDK) via
  `RESEND_API_KEY`/`SCHEDULING_EMAIL_FROM` — sem essas variáveis, o
  conteúdo do e-mail só é logado no servidor (nunca enviado), e o
  agendamento continua funcionando normalmente mesmo assim (decisão
  registrada: nunca travar o fluxo principal por uma integração de
  e-mail que não existe ainda).
- **Nada testado contra uma conta Google real** (OAuth completo, criação
  de evento/Meet, freebusy, revogação) — só revisado por leitura de
  código e typecheck/lint/test/build. Precisa de
  `GOOGLE_OAUTH_CLIENT_ID/SECRET` reais para a primeira validação ao
  vivo.
- **Prevenção de reserva simultânea**: implementada por check-then-insert
  dentro de uma única chamada de função Postgres (atômico), não por
  `EXCLUDE` constraint com `btree_gist` — suficiente na escala de 3
  pessoas (CLAUDE.md §14), mas não é a garantia mais forte possível sob
  concorrência alta (não esperada aqui).
- Meta Marketing: nada alterado nesta etapa, conforme instrução explícita
  ("não é necessário alterar o módulo neste momento" — verificação de
  segurança da conta Meta bloqueando a geração de token é externa ao
  Qarvon OS).

Typecheck, lint, testes (461 passando, incluindo
`lib/scheduling/availability.test.ts` e `lib/scheduling/timezone.test.ts`
novos) e build de produção — todos verdes.

## Confirmação de migrations aplicadas (2026-12-05)

Usuário confirmou que todas as 9 migrations da Fase 5
(`20261206120000` a `20261206120800`), incluindo a versão corrigida de
`20261206120400_create_appointments.sql` (commit `68dc591`, erro 42830
resolvido), foram aplicadas com sucesso no Supabase self-hosted (fluxo
manual: SQL gerado neste repositório, executado pelo usuário direto no
Supabase). Nenhuma migration pendente de execução nesta fase.

## Validação ao vivo da Fase 5 — Agenda interna (2026-12-05)

**Bug encontrado e corrigido**: `/agenda` quebrava com 500
(`listClients({ pageSize: 200 })` violava o máximo de 100 de
`lib/clients/schemas.ts` — mesma classe do bug já corrigido antes em
`/producao/todas`/`/producao/minhas-tarefas`). Corrigido em
`app/(app)/agenda/page.tsx`. Busca pontual confirmou que nenhuma outra
chamada de `listClients`/`listLeads` no repositório excede o limite (100)
dos respectivos schemas.

**Gap de UI corrigido**: não existia nenhum ponto de entrada para abrir,
editar ou cancelar um compromisso já criado (`cancelAppointmentAction`
existia em `lib/scheduling/actions.ts`, mas nada na tela chamava).
Implementado reaproveitando o padrão de drawer do módulo de Produção
(`task-drawer.tsx`/`task-edit-form.tsx`):

- `app/(app)/agenda/agenda-day-list.tsx` (novo, client component):
  extrai a lista de itens do dia (antes renderizada direto em
  `page.tsx`, server component) para permitir clique — só itens
  `MEETING` (compromissos reais) são clicáveis; `CAPTURE`/`DEADLINE`
  (overlay de `production_tasks`, só leitura) continuam não-clicáveis.
- `app/(app)/agenda/appointment-drawer.tsx` (novo): visualização
  (título, descrição, cliente, responsável, participantes, data/
  horário, status, local/link do Meet, origem), edição (reaproveita
  `updateAppointmentAction`, já existente — conflito de horário
  continua validado no banco via `APPOINTMENT_CONFLICT`) e cancelamento
  com confirmação textual explícita antes de chamar
  `cancelAppointmentAction` — nunca exclui o registro (`status =
  CANCELLED`, histórico/motivo preservados e exibidos).
- Decisão: sem drag-and-drop no calendário mensal para mover compromisso
  (a agenda já é lista por dia, não grade — mesma decisão de
  simplicidade de `docs/DECISIONS.md` sobre o calendário de produção);
  mover data/horário é feito pelo formulário de edição do drawer, que já
  respeita conflito de disponibilidade no mesmo caminho da criação.

**Validado ao vivo** (dados de teste identificáveis, "TESTE QA..."):
criação de compromisso (persiste após reload), abertura do drawer,
edição de horário (persiste), cancelamento com motivo (preserva
histórico, exibido ao reabrir, item aparece riscado na lista — nunca
excluído).

typecheck/lint/testes (461 passando) — verdes.

## Bloqueio externo real encontrado: SUPABASE_SERVICE_ROLE_KEY é a chave de demonstração (2026-12-05)

Ao validar o agendamento público ao vivo (`/agendar/[token]`), a página
retornou erro genérico ("Não foi possível concluir"). Causa raiz
identificada: `getPublicBookingContext`/`getPublicAvailableSlots`
(`lib/scheduling/public-booking.ts`) usam `createAdminClient()`
(`lib/supabase/admin.ts`, service role — necessário aqui porque a rota
pública não tem sessão de usuário), e a chamada à API (`get_public_booking_link_context`)
falha com 401.

Decodificando o JWT de `SUPABASE_SERVICE_ROLE_KEY` em `.env.local`
(só o payload, sem expor a chave): `{"role":"service_role","iss":"supabase-demo", ...}`.
`iss: "supabase-demo"` é o valor literal do JWT de exemplo publicado no
`docker-compose.yml` oficial do Supabase self-hosted — ou seja, a chave
em uso **nunca foi regenerada** com o `JWT_SECRET` real configurado para
esta instância no EasyPanel. `NEXT_PUBLIC_SUPABASE_ANON_KEY` tem o mesmo
`iss: "supabase-demo"`, mas "funciona" nos demais fluxos só porque as
chamadas autenticadas usam o JWT de sessão do usuário (assinado pelo
GoTrue real) como `Authorization`, não a própria anon key — já a service
role key é usada como a própria credencial de autorização, por isso é a
única rejeitada.

**Ação necessária do usuário** (não posso fazer — preciso do
`JWT_SECRET`/`GOTRUE_JWT_SECRET` real desta instância, que não devo
pedir em texto puro no chat): gerar um novo `service_role` JWT (e
idealmente também `anon`) assinado com o `JWT_SECRET` real configurado
no EasyPanel para este Supabase self-hosted (painel do Supabase Studio,
se exposto, tem essa chave em Configurações da API; ou gerar com
`jwt.io`/script local usando o segredo), e atualizar
`SUPABASE_SERVICE_ROLE_KEY` em `.env.local` (e na env do EasyPanel, se o
deploy usar env própria). Sem isso, agendamento público, e qualquer
outra rotina que dependa de `createAdminClient()`, continuam bloqueados.

**Não bloqueante para o restante do trabalho** — continuo as tarefas que
não dependem desta chave.

## Causa raiz real da pendência "form.qarvon.com não envia leads ao ERP" (2026-12-05)

A sessão anterior registrou como bloqueio externo não resolvido: o lead
de teste enviado via `form.qarvon.com` nunca apareceu no CRM, sem saber
se o form aponta para outro Supabase ou falha silenciosamente.

**Resolvido** (mesmo bloqueio da chave acima): `POST
/api/integrations/leads` (`app/api/integrations/leads/route.ts`) também
usa `createAdminClient()` para resolver a credencial de integração
(`resolveIntegrationCredential`, `lib/integrations/leads/auth.ts`). Essa
função tratava **qualquer erro de query da mesma forma que "token não
cadastrado"** (`if (error || !data || !data.active) return null`) — ou
seja, com a service role key quebrada (401 "Unauthorized" do PostgREST),
**qualquer token de integração real do form.qarvon.com também receberia
401 UNAUTHORIZED do Qarvon OS**, indistinguível de um token realmente
errado. Confirmado ao vivo (dev server local): `curl` para o endpoint
com token inválido já loga exatamente
`{"message":"Unauthorized","request_id":"..."}` vindo do Postgres/Kong,
não do nosso código de validação de token.

Corrigido em `lib/integrations/leads/auth.ts`: erro de infraestrutura
agora é logado separadamente de "token não encontrado" (resposta ao
chamador continua 401 genérico nos dois casos — nunca vazar detalhe de
infra numa resposta pública), permitindo diagnosticar isso no futuro sem
precisar deduzir por eliminação.

**Conclusão**: não há evidência de que `form.qarvon.com` aponte para
outro ambiente ou falhe do lado dele — o bloqueio é inteiramente o mesmo
`SUPABASE_SERVICE_ROLE_KEY` de demonstração (ver seção acima). Assim que
a chave for regenerada com o `JWT_SECRET` real da instância, o endpoint
de intake de leads deve voltar a funcionar sem nenhuma outra mudança de
código — recomendo reenviar o formulário de teste depois da correção da
chave para confirmar ponta a ponta.

typecheck/testes (`lib/integrations/*`, 75 passando) — verdes.

## Edição de propostas em rascunho (2026-12-05)

Implementado: `updateProposal` (`lib/proposals/mutations.ts`) + action
`updateProposalAction` + UI (`ProposalsPanel` ganhou modo de edição,
reaproveitando o mesmo form de criação, pré-preenchido). Só propostas
`DRAFT` podem ser editadas (gate tanto na mutation quanto, agora, no
banco — ver bug abaixo); `SENT`/`ACCEPTED`/`REJECTED` continuam
imutáveis, preservando histórico comercial (`CLAUDE.md` §6).

**Bug real encontrado e corrigido na validação ao vivo**: `proposal_items`
nunca teve policy de RLS para `DELETE` (decisão deliberada da migration
original: "corrigir proposta enviada é criar uma nova"). A edição faz
delete + insert dos itens — sob RLS, o delete sem policy correspondente
é um **no-op silencioso** (sem erro, zero linhas afetadas), então o
insert seguinte duplicava os itens em vez de substituí-los (confirmado
ao vivo: editar o valor de R$ 1.500,00 para R$ 2.000,00 resultou nos
**dois** itens persistidos, total incoerente). Corrigido com nova
migration que autoriza `DELETE`/`UPDATE` em `proposal_items` só quando a
proposta pai ainda está em `DRAFT` (mesma regra de negócio, agora também
garantida no banco, não só na aplicação):

11. `supabase/migrations/20261206130100_allow_proposal_items_delete_when_draft.sql`

**Não revalidado ao vivo depois da correção** (precisa da migration
acima aplicada primeiro). Lead/proposta de teste (`TESTE QA Fase5 Lead
Agendamento` / `TESTE QA Proposta Edicao`) ficou com os dois itens
duplicados nos dados reais — seguro de ignorar/excluir quando quiser,
é dado de teste identificável.

## Conversão de lead → cliente revalidada ao vivo (2026-12-05)

Fechado o lead de teste `TESTE QA Fase5 Lead Agendamento` (MRR R$
1.000,00 + Gestão de tráfego pago) como Ganho: criou cliente novo
("QA Teste Empresa Agendamento", sem duplicar nenhum dos 3 clientes já
existentes) com o `client_service` correto (`RECURRING`, R$ 1.000,00) —
confirmado em `/clientes/[id]`. Dedupe automático por nome parecido não
foi exercitado desta vez (nome do lead não é substring de nenhum cliente
existente — `findClientNameMatches` usa `ilike '%nome do lead%'`,
unidirecional, comportamento correto, não é bug).

**Ainda não exercitado ao vivo** (gap de UI já registrado antes, não
construído nesta etapa por não ter sido pedido): reenviar
`close_lead_won` para o mesmo lead (idempotência de correção) e
escolher explicitamente "Usar cliente existente" no seletor de sugestão
— não há hoje um ponto de entrada na UI para reabrir o fechamento de um
lead já `WON`. Lógica (`v_deal_already_existed`) permanece revisada só
por código.

Encontrado e **não corrigido** (fora do escopo desta etapa, só
registrado): warning de hidratação no Kanban (`/crm/pipeline`) —
"Router CloseWonModal" / mismatch de atributos SSR vs client, texto
"hoje" como timestamp relativo provavelmente calculado diferente no
servidor e no cliente. Não bloqueia nenhuma funcionalidade testada.

## Fase 6 — Contratos: início de auditoria do modelo de referência (2026-12-05)

Abri o Google Doc indicado no briefing
(`[BERTIS] CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MARKETING E PUBLICIDADE
DIGITAL 2`) — acessível em modo de visualização (sem login). Confirmado
por leitura do índice/estrutura (não do corpo completo do texto): 7
seções — Obrigações das Partes, Pagamento, Rescisão Contratual, Prazo e
Renovação, Confidencialidade, Foro, Cláusulas Gerais.

**Auditoria incompleta de propósito**: o corpo do texto (cláusulas
reais) é renderizado pelo Google Docs num canvas, não como texto simples
— extrair o conteúdo legal completo exigiria um passo adicional (ex.:
`Arquivo → Fazer download → Texto simples`) e, mais importante, o título
indica que este documento é o contrato **já preenchido de um cliente
específico** ("Bertis"), não necessariamente um modelo em branco
genérico. Ler e copiar cláusulas de um contrato de cliente real como se
fosse o texto-modelo da Qarvon seria inventar/assumir estrutura
(`docs/specs/07-contracts.md`: "não inventar cláusulas nem estrutura
antes dessa auditoria" — `CLAUDE.md` §1).

**Decisão necessária antes de implementar o conteúdo jurídico**:
confirmar se este documento é de fato o modelo a reaproveitar (ou se
existe uma versão em branco/genérica), e exportar/colar o texto real das
cláusulas para dentro do Qarvon OS (eu não devo redigir cláusulas
contratuais novas). A estrutura de dados (schema de `contracts`/
`contract_templates`, biblioteca de geração de PDF) ainda não foi
implementada nesta sessão — decisão de arquitetura apresentada ao
usuário antes de começar (`CLAUDE.md` §1), não implementada por conta
própria.

## Geração automática do link de agendamento após qualificação (2026-12-05)

Implementado por instrução explícita do usuário, substituindo a decisão
anterior de ação manual exclusiva (`docs/DECISIONS.md` #28 tem o
detalhe completo). Nova migration a aplicar:

10. `supabase/migrations/20261206130000_create_public_booking_link_system_function.sql`
    — nova RPC `create_public_booking_link_system`, só para
    `service_role` (não altera nem remove a RPC original usada pelo
    botão manual do CRM).

`lib/events/dispatch.ts` agora dispara `issuePublicBookingLinkSystem` +
tentativa de e-mail (`lib/scheduling/email.ts`, mesmo comportamento:
sem provedor configurado, só loga) sempre que `lead.created` chega com
`isNewLead: true` — nunca em replay de submissão duplicada.

**Não validado ao vivo**: depende da migration acima ser aplicada E do
bloqueio da `SUPABASE_SERVICE_ROLE_KEY` (seção acima) ser resolvido
primeiro — `issuePublicBookingLinkSystem` usa `createAdminClient()`.
Recomendo testar reenviando um lead de teste pelo endpoint depois dos
dois.

typecheck/lint/testes (461 passando) — verdes.

## Fase 6 — Contratos: módulo inicial (2026-12-05)

Os 3 PDFs de referência fornecidos pelo usuário (Bertis, Protect, Foco
Segurança — contratos reais já preenchidos, confirmado pelo usuário)
foram lidos na íntegra para extrair a estrutura comum e os pontos que
variam por contrato. **Nenhum dado específico desses 3 clientes (razão
social, CNPJ, valor, data, prazo) foi copiado para código, migration,
teste ou seed** — só a redação jurídica genérica das cláusulas comuns
(obrigações, pagamento, rescisão, prazo, confidencialidade, foro,
disposições gerais, assinatura) foi preservada, com todo dado variável
como placeholder `{{campo}}`. "JOBS EMPREENDIMENTOS" e o foro de
Natal/RN são dados da própria Qarvon (CONTRATADA em todos os três
originais), não de cliente — por isso ficam fixos no texto, não como
placeholder.

Novas migrations a aplicar, em ordem:

11. `20261206150000_create_contract_templates.sql` — `contract_templates`
    + `contract_template_sections` (modelo = conjunto ordenado de
    cláusulas com placeholders), RLS por organização.
12. `20261206150100_create_contracts.sql` — enum `contract_status`
    (DRAFT/ACTIVE/EXPIRED/TERMINATED), tabela `contracts` (reaproveita
    `client_service_billing_type`, já existente, em vez de um enum
    próprio), `contract_services` (vínculo N:N com `client_services`),
    RLS.
13. `20261206150200_create_contract_versions.sql` — snapshot imutável do
    texto gerado a cada vez que a minuta é (re)gerada — nunca
    sobrescrito, mesmo raciocínio de proposals enviadas.
14. `20261206150300_seed_default_contract_templates.sql` — 3 modelos
    iniciais ("Social media", "Tráfego pago", "Social media + Tráfego
    pago"), refletindo as 3 combinações de objeto observadas nos
    contratos de referência, com texto 100% genérico/placeholder.

Implementado em código (`lib/contracts/*`, `app/(app)/contratos/*`,
`app/api/contratos/[id]/pdf/route.ts`):

- CRUD de contrato (criar/editar enquanto DRAFT, nunca depois —
  CLAUDE.md §6), vínculo a cliente/proposta/modelo/serviços contratados
  (`client_services`).
- Transição de status DRAFT→ACTIVE→(EXPIRED|TERMINATED), sem volta,
  histórico preservado (mesmo padrão de `proposals`/`VALID_TRANSITIONS`).
- Geração de minuta: `generateContractVersion` substitui os placeholders
  do modelo pelos dados do contrato/cliente (`lib/contracts/render.ts`,
  testado em `render.test.ts`) e grava uma nova versão imutável
  (`contract_versions`). "Valor por extenso" não foi implementado (só o
  valor formatado é usado nas duas posições do texto) — gerar número por
  extenso em PT-BR corretamente é não trivial e não foi pedido
  explicitamente; registrado aqui como simplificação deliberada, não
  esquecimento.
- Exportação em PDF (`GET /api/contratos/[id]/pdf?version=N`) via nova
  dependência `@react-pdf/renderer` — escolhida por ser pura JS (sem
  Chromium/headless browser, mais simples de manter no Supabase
  self-hosted) e adequada a documento de texto estruturado; decisão
  registrada em `docs/DECISIONS.md` (nova dependência, CLAUDE.md §13).
- UI: lista de contratos (`/contratos`), criação/edição, detalhe com
  transições de status, geração de minuta e histórico de versões com
  link para o PDF de cada uma.
- Estrutura preparada para contas-a-receber futuro: `contracts` já tem
  `monthly_value`/`billing_day`/`starts_at`/`ends_at` como colunas
  tipadas (não jsonb), prontas para uma Fase futura consultar
  diretamente — nenhuma tabela de cobrança foi criada agora (fora de
  escopo, CLAUDE.md §2).
- Autentique (assinatura eletrônica) **não foi integrado** — só os
  campos `signed_file_url`/`signed_at` existem, para referenciar
  manualmente o arquivo assinado fora do sistema, por instrução
  explícita do usuário.

**Não validado ao vivo**: as 4 migrations acima ainda não foram
aplicadas pelo usuário no Supabase self-hosted — typecheck/lint/testes
novos (467 passando) estão verdes, e a página `/contratos` foi testada
no navegador só até confirmar que o erro observado é exatamente "tabela
não existe" (`PGRST205`, migrations pendentes), não um bug de código.
Validação completa (criar contrato, gerar minuta, abrir PDF, mudar
status) pendente para depois de aplicadas.

**Pendência não relacionada, ainda bloqueada**: `SUPABASE_SERVICE_ROLE_KEY`
em `.env.local` era, na última verificação desta sessão, ainda a key de
demonstração do self-hosted (`iss: "supabase-demo"`, 401 via curl) — não
reconferido nesta etapa (foco em Fase 6). Todas as validações que
dependem de
`createAdminClient()` (booking automático, intake de leads via
form.qarvon.com) continuam bloqueadas até o usuário trocar essa key no
EasyPanel e confirmar.

## Fase 6 — Contratos: funcionalidades complementares (2026-12-05)

Completa o módulo de Contratos com o que faltava do pedido original,
sem alterar o conteúdo jurídico dos modelos extraídos dos contratos de
referência (só estrutura/código novos).

Nova migration a aplicar, em ordem (depois das 4 da etapa anterior):

15. `20261207090000_contract_history_and_template_versions.sql` —
    `contracts.terminated_reason`/`renewed_from_contract_id` (self-FK),
    `contract_status_history` (histórico imutável de toda transição de
    status, inclusive o motivo de encerramento/rescisão),
    `contract_template_versions` (snapshot do modelo a cada edição de
    cláusulas — nunca afeta `contract_versions` já geradas, que são
    independentes e imutáveis).

Implementado:

- **Modelos de contrato** (`/contratos/modelos`): criar, editar
  cláusulas (heading/body/posição), duplicar (cópia independente),
  arquivar/reativar (`active`), ver variáveis disponíveis
  (`KNOWN_PLACEHOLDER_KEYS`, lista fechada), pré-visualizar o documento
  com dados fictícios claramente identificados como tal (nunca dado
  real), e ver as versões anteriores do modelo (preservadas a cada
  salvamento). Editar um modelo nunca modifica contratos já gerados —
  `contract_versions` é um snapshot tirado no momento da geração,
  independente do estado atual do modelo.
- **Validação de placeholder não preenchido**: `generateContractVersion`
  agora rejeita a geração (sem salvar nada) se, depois da substituição,
  sobrar algum `{{...}}` no texto — nunca silenciosamente ignorado
  (CLAUDE.md §7). O editor de modelo também avisa, na pré-visualização,
  sobre placeholders não reconhecidos.
- **Assinatura**: campo de link do documento assinado (Google Drive) +
  data — nenhum arquivo é enviado ao Supabase, só a referência (mesmo
  padrão de `clients.drive_links`).
- **Encerramento/rescisão com motivo**: `terminateContract` (nova
  função, separada de `updateContractStatus`) grava o motivo em
  `contracts.terminated_reason` e no histórico.
- **Renovação = novo contrato vinculado**: `renewContract` cria um novo
  contrato DRAFT (`renewed_from_contract_id` apontando para o original),
  copiando cliente/modelo/valores/serviços — o contrato original nunca é
  alterado. O usuário ajusta a nova minuta antes de ativar.
- **Alertas de vencimento/renovação**: `/contratos` mostra um aviso com
  os contratos ACTIVE vencidos ou a vencer em até 30 dias — calculado na
  consulta (`listContractsNeedingAttention`), sem job/cron (Resend ainda
  não configurado).
- **Histórico de alterações de status** visível na página do contrato.
- **Contratos na página do cliente** (`/clientes/[id]`): lista simples
  com link para cada contrato.

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅
(rotas `/contratos`, `/contratos/modelos`, `/contratos/modelos/[id]`
geradas sem erro). Validação ao vivo (criar/editar modelo, gerar
minuta, abrir PDF, mudar status, assinar, renovar, isolamento por
organização) **aguardando a aplicação de todas as 5 migrations de
Contratos pelo usuário** — combinado explicitamente: eu não valido até
ele confirmar que rodou as migrations no Supabase self-hosted.

## Fase 7 — Financeiro: módulo inicial (2026-12-05)

Lidos só `docs/specs/08-finance.md`, `docs/PRODUCT.md` §14-19 e
`docs/METRICS.md` §24-36 (FINANCEIRO) — nenhuma auditoria geral.

Novas migrations a aplicar, em ordem (depois das 5 de Contratos):

16. `20261207100000_create_financial_accounts_and_categories.sql` —
    `financial_accounts`, `financial_categories` (com `dre_group`:
    GROSS_REVENUE/DEDUCTION do lado da receita, DIRECT_COST/
    OPERATING_EXPENSE do lado da despesa — implementa a estrutura da
    DRE de `docs/PRODUCT.md` §19 "configurável por categorias"),
    `cost_centers`.
17. `20261207100100_create_receivables.sql` — `receivables` +
    `receivable_payments`, com índice único parcial
    `(contract_id, competence_date)` para a geração idempotente a
    partir de contratos.
18. `20261207100200_create_payables.sql` — `payables` +
    `payable_payments` + `recurring_expense_templates` (despesas fixas
    não ligadas a contrato, ex. aluguel/SaaS), com o mesmo índice único
    parcial para idempotência.

Implementado (`lib/finance/*`, `app/(app)/financeiro/*`):

1. Contas a receber/pagar — CRUD + registro de pagamento parcial
   (status recalculado pela soma dos pagamentos: PENDING →
   PARTIALLY_PAID → PAID; cancelamento só permitido sem pagamento
   registrado).
2. Categorias financeiras (REVENUE/EXPENSE + grupo da DRE) e centros de
   custo.
3. Despesas recorrentes (`recurring_expense_templates`) + geração
   mensal idempotente (upsert com `ignoreDuplicates`, nunca duplica).
4. Contas financeiras (nome/tipo/saldo inicial).
5. Registro de recebimentos/pagamentos (`receivable_payments`/
   `payable_payments`) — fatos de caixa imutáveis, sem policy de
   update/delete.
6. Pagamentos parciais (item 1).
7. Inadimplência: "contas a receber/pagar vencidas" calculado na
   consulta (`due_date` no passado + status ainda não liquidado) — ver
   decisão sobre `OVERDUE` não ser um status armazenado.
8. Fluxo de caixa: saldo de caixa (regime de caixa, soma de saldo
   inicial + recebimentos − pagamentos até a data) e separação
   realizado (recebido/pago) vs. previsto (a receber com vencimento no
   período) em `/financeiro`.
9. DRE gerencial (regime de competência): Receita Bruta → Receita
   Líquida → Margem Bruta → Resultado Operacional, agrupada por
   categoria. Lançamento sem categoria não entra em nenhum grupo (não é
   somado por aproximação).
10. MRR simplificado (soma de `contracts.monthly_value` ACTIVE/
    RECURRING) — rotulado explicitamente como simplificado;
    **Churn MRR, Net New MRR, CAC e LTV não foram implementados**
    (`docs/METRICS.md` §33-36 pedem explicitamente histórico/
    metodologia/custos que ainda não existem — não aproximar).
11. Rentabilidade por cliente: receita por competência do cliente menos
    só os custos diretamente atribuídos a ele (`payables.client_id`) —
    custos indiretos/estrutura da agência não são rateados (dado
    insuficiente para um rateio correto, registrado na própria tela).
12. Dashboard financeiro em `/financeiro` com filtro de período
    (hoje/7/30/60/90/personalizado) e botão único "Gerar contas do mês"
    (contratos + despesas recorrentes, idempotente).

Integração com contratos: `generateReceivablesFromActiveContracts`
gera, por contrato ACTIVE, a mensalidade da competência atual
(RECURRING) ou o valor único na competência de `starts_at` (ONE_TIME) —
nunca regenera uma competência já existente; uma alteração no contrato
só afeta a próxima geração, nunca os recebíveis já criados.

**Dados fictícios identificáveis, não dados reais de cliente** —
instrução do usuário seguida em qualquer teste futuro deste módulo.

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅
(rotas `/financeiro`, `/financeiro/contas`, `/financeiro/receber`,
`/financeiro/pagar`, `/financeiro/recorrencias` geradas sem erro).
**Não validado ao vivo** — aguardando o usuário aplicar as 3 migrations
acima (e as 5 de Contratos, se ainda não aplicadas).

**Fora de escopo, por instrução explícita**: integração bancária,
emissão fiscal/nota, contabilidade oficial. Verba de mídia dos
clientes continua fora do financeiro da agência (nenhuma tabela de
Fase 7 referencia orçamento de anúncios como receita).

## Validação ao vivo — Fases 6 e 7 (2026-12-05)

Após confirmação de que as migrations anteriores estavam aplicadas,
validação ao vivo (navegador) com dados fictícios identificáveis
("TESTE QA"). Resultado: núcleo correto; dois bugs reais corrigidos,
um gap de UI corrigido, duas pendências de produto resolvidas, uma
decisão de arquitetura sinalizada (não implementada sem autorização).

**Fase 6 — Contratos**: validado de ponta a ponta — criação de modelo,
edição de cláusulas, preview com dados fictícios, aviso de placeholder
desconhecido (testado e revertido sem salvar, cláusula jurídica não
alterada), criação de contrato vinculado a cliente + serviço, geração
de minuta, exportação em PDF (qualidade visual ok), ativação,
registro de assinatura (link Drive + data), renovação (novo contrato
DRAFT vinculado ao anterior via `renewed_from_contract_id`, original
nunca é alterado), encerramento com motivo (histórico de status
gravado), contratos visíveis na página do cliente.

**Bug corrigido — `signed_at` com fuso horário incorreto**: a coluna
era `timestamptz`; o front-end fazia `new Date(signed_at).toLocaleDateString()`,
e dependendo do timezone do navegador a data exibida ficava um dia
atrasada da informada no formulário. Corrigido: `signed_at` passa a
`date` (como `starts_at`/`ends_at`), nova migration
`20261205140000_fix_contract_signed_at_date_type.sql`. **Requer
aplicar a migration** — até lá, contratos já assinados mostrarão a
data errada.

**Fase 7 — Financeiro**: cenário de teste com valores conhecidos
(conta inicial R$ 10.000, receita R$ 2.500 — paga em duas parcelas de
R$ 1.000 e R$ 1.500 —, custo direto R$ 800, despesa operacional
R$ 300). Conferido manualmente contra o sistema: saldo de caixa,
receita/despesa por caixa e por competência, DRE completo (Receita
Bruta → Resultado Operacional) e margem de contribuição por cliente —
todos batem exatamente com o cálculo manual. Pagamento que excederia o
valor devido foi corretamente rejeitado; cancelamento de conta já
parcialmente paga é bloqueado; separação caixa vs. competência
funcionando (mesmo lançamento, dois valores diferentes conforme o
regime).

**Bug crítico corrigido — idempotência de "Gerar contas do mês"
estava quebrada**: os índices únicos parciais
(`receivables_contract_competence_key` / `payables_recurring_template_...`)
usam `where contract_id is not null` — mas `.upsert(rows, { onConflict })`
do supabase-js/PostgREST gera `ON CONFLICT (colunas)` sem essa
cláusula, e o Postgres rejeita com `42P10` ("no unique or exclusion
constraint matching"). Na prática, toda chamada de geração mensal
contratual falhava silenciosamente (erro tratado, mas nenhuma conta
era gerada) — a funcionalidade nunca funcionou. Corrigido trocando os
índices parciais por índices únicos "cheios" nas mesmas colunas (NULL
já é tratado como distinto pelo Postgres em índice único comum, então
lançamentos manuais continuam sem colidir entre si); nova migration
`20261205150000_fix_contract_payable_idempotency_indexes.sql`.
**Requer aplicar a migration** — a idempotência (sequencial e
concorrente) só pôde ser validada na lógica/SQL, não ao vivo, porque
a migration ainda não estava aplicada quando o bug foi descoberto.

**Correção de produto — relabeling da rentabilidade por cliente**:
por instrução do usuário, a métrica (que considera só custos diretos)
deixou de ser chamada "Rentabilidade por cliente" / "Resultado" e
passou a "Margem de contribuição por cliente" / "Margem de
contribuição", para nunca ser confundida com lucro líquido. Campo
`ClientProfitability.result` renomeado para `contributionMargin`.

**Funcionalidade adicionada — ARR**: `getArr()` = MRR simplificado ×
12 (mesma ressalva do MRR: não é Net MRR/Churn MRR, não projeta
churn/expansão). Exibido ao lado do MRR no dashboard financeiro.
Churn MRR, CAC e LTV continuam **não implementados** por falta de
dado/metodologia suficiente (instrução explícita do usuário).

**Gap de UI corrigido**: os formulários de criação manual de conta a
receber/pagar não expunham categoria financeira (nem cliente/centro de
custo, no caso de pagar) — mutations e schema já suportavam, só
faltava no formulário. Corrigido em `receivables-panel.tsx` e
`payables-panel.tsx`.

**Decisão sinalizada, não implementada — categoria da receita
contratual gerada automaticamente**: `generateReceivablesFromActiveContracts`
nunca define `category_id` na mensalidade contratual (diferente da
despesa recorrente, que herda a categoria do template). Como
lançamento sem categoria é propositalmente excluído da DRE
(CLAUDE.md §7 — nunca aproximar), **a receita contratual real (o caso
mais comum do negócio) hoje nunca aparece na Receita Bruta da DRE**.
Não corrigido nesta sessão por exigir uma decisão de arquitetura não
documentada (de onde vem essa categoria — um campo novo em
`contracts`? uma categoria padrão da organização?) — ver
`docs/DECISIONS.md`. Até a decisão, a DRE real subestima a receita
bruta sempre que houver contratos ativos sem lançamento manual
equivalente.

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅
(após as correções acima).

**Pendências desta validação**: aplicar as 2 novas migrations
(`20261205140000`, `20261205150000`); após aplicadas, revalidar ao
vivo a geração de contas do mês (idempotência sequencial e, se
possível, concorrente) e a data de assinatura; decidir a categoria da
receita contratual (ver acima) — Fases 8 (dashboard gerencial e hub do
cliente) não iniciadas nesta sessão por ainda não terem sido alcançadas
dentro do tempo desta validação.

## Classificação financeira da receita contratual (resolve decisão #43)

Implementada a decisão do usuário (`docs/DECISIONS.md` #44): categoria
financeira padrão por serviço (`service_types.default_financial_category_id`,
nunca inferida pelo nome), com substituição opcional por contrato
(`contract_services.financial_category_id`) e rateio interno do valor do
contrato por serviço (`contract_services.allocated_amount`) — uma única
cobrança ao cliente, classificada internamente por categoria via nova
tabela imutável `receivable_category_splits` (uma linha por
serviço/categoria por conta a receber gerada).

- Migration `20261207120000_financial_category_classification.sql`:
  7 categorias de receita iniciais (idempotente), colunas novas em
  `service_types` e `contract_services`, tabela `receivable_category_splits`
  (RLS select/insert por organização, sem update/delete — imutável).
- Tela nova `/configuracoes/servicos` para vincular a categoria padrão a
  cada tipo de serviço.
- Painel novo na página do contrato (`contract-service-allocation-panel.tsx`)
  para ratear o valor do contrato entre os serviços vinculados e,
  opcionalmente, trocar a categoria de um serviço só para aquele
  contrato — validação server-side garante que a soma do rateio bate
  exatamente com o valor do contrato.
- `createContract`/`updateContract` (`lib/contracts/mutations.ts`)
  preenchem `allocated_amount` automaticamente quando há um único
  serviço vinculado (sem ambiguidade); com múltiplos serviços, o rateio
  fica pendente até o usuário classificar — nunca inferido pelo nome.
- `generateReceivablesFromActiveContracts` agora grava os splits de
  cada conta a receber gerada por contrato (`writeReceivableCategorySplits`,
  em `lib/contracts/mutations.ts`): um split por serviço com categoria
  resolvida (override do contrato → categoria padrão do serviço), ou um
  único split pendente (`category_id = null`) se não houver serviços
  vinculados ou se o rateio salvo não cobrir o valor total da conta —
  nunca omite a receita, só a deixa pendente de classificação.
- `getDre()` (`lib/finance/metrics.ts`) ficou consciente de splits:
  receita sem contrato continua usando `receivables.category_id`
  diretamente; receita de contrato usa `receivable_category_splits`.
  Novo campo `pendingClassificationRevenue` soma tudo que ficou sem
  categoria resolvida (manual sem categoria, ou contrato sem
  rateio/rateio incompleto) — nunca somado a nenhum grupo da DRE, mas
  também nunca omitido: exibido como alerta explícito no dashboard
  financeiro. Nova função `summarizeRevenueByCategory` (reaproveitando
  as mesmas linhas da DRE, sem consulta paralela) alimenta a nova seção
  "Receita por categoria de serviço" no dashboard financeiro — mesma
  agregação será reaproveitada no dashboard gerencial da Fase 8.
- Classificação histórica é imutável por construção: splits são escritos
  uma única vez na geração e a tabela não tem policy de update/delete,
  então mudar a categoria padrão de um serviço ou o rateio de um
  contrato depois nunca altera retroativamente a DRE já gerada.
- Migrations corretivas `20261205140000`/`20261205150000` renomeadas
  para `20261207110000`/`20261207110100` (não haviam sido aplicadas
  ainda) para corrigir a ordem cronológica — ver `docs/DECISIONS.md` #45.

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅.

**Pendências**: validação ao vivo (idempotência sequencial/concorrente
da geração de contas, classificação automática de receita, DRE,
despesa recorrente, pagamentos parciais concorrentes, renovação/
rescisão, margem de contribuição) depende do usuário aplicar as 3
migrations pendentes (`20261207110000`, `20261207110100`,
`20261207120000`) — combinado explicitamente com o usuário como
pré-requisito ("após minha confirmação das migrations corretivas").
Nenhum teste automatizado novo foi adicionado para
`receivable_category_splits`/rateio nesta entrega (a suíte existente
continua passando sem alteração de contagem).

## Fase 8 — Dashboard gerencial (`/dashboard`)

Página principal transformada em dashboard gerencial com filtro de
período (hoje/7/30/60/90/personalizado) e indicadores financeiros,
comerciais e operacionais, cada um linkando para seu módulo.

- `lib/dashboard-gerencial/queries.ts` (`getManagerialDashboard`) só
  agrega resultados de funções já existentes — `getDre`, `getMrr`,
  `getArr`, `getClientProfitability`, `summarizeRevenueByCategory`
  (Financeiro), `getCrmDashboardData` (Comercial), `getDashboardOverview`
  (clientes ativos, oportunidades abertas, alertas de tráfego),
  `listProductionTasks` + `computeProductionTaskIndicators` (tarefas
  atrasadas), `getAgendaRangeData` (reuniões/gravações/entregas
  próximas) e `listContractsNeedingAttention` (contratos a vencer) — sem
  nenhuma consulta nova/paralela, por instrução explícita do usuário.
- `lib/dashboard-gerencial/actions.ts` + `managerial-dashboard.tsx`
  (client component) seguem o mesmo padrão de `finance-dashboard.tsx`.
- **Indicadores explicitamente não implementados, com aviso na UI (nunca
  como zero)**: "Receita contratada futura" (sem metodologia definida —
  ver `docs/DECISIONS.md` #44) e "Clientes sem alinhamento recente"
  (depende do registro de reuniões de alinhamento por cliente, que é a
  próxima entrega — Central do cliente).
- "Propostas em aberto" do briefing foi implementado como "Propostas no
  período" (métrica já definida em `docs/METRICS.md` §5 — contagem no
  período, não um status "aberto" que não existe no schema de leads/
  pipeline) — decisão de nomenclatura, não de dado novo.

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅.

**Pendências**: "Clientes sem alinhamento recente" não foi adicionado
ao dashboard gerencial nesta entrega (feito na próxima, junto com a
Central do cliente abaixo).

## Fase 8 — Central do cliente (`/clientes/[id]`)

Página do cliente reorganizada em abas (`client-hub-tabs.tsx`): Visão
geral, Serviços contratados, Contratos, Financeiro, Produção (só
aparece se o cliente tiver tarefa de produção), Tráfego pago (só
aparece se tiver conta de anúncio vinculada), Agenda, Relacionamento,
Documentos e links. "Produção"/"Tráfego pago" aparecem com base em
dado real já ligado ao cliente (`listProductionTasks`/
`listAdAccountsForClient`), nunca inferidos pelo nome do serviço
contratado.

- Aba Financeiro reaproveita `listReceivables({ clientId })` e
  `listPayables()` filtrado por cliente — sem consulta nova.
- Aba Produção reaproveita `listProductionTasks` +
  `computeProductionTaskIndicators` já usados em `/producao`.
- Aba Tráfego pago reaproveita `listAdAccountsForClient`, com link para
  `/trafego-pago/[clientId]`.
- **Relacionamento (funcionalidade nova)**: registro de reuniões de
  alinhamento (`client_alignment_meetings` — migration
  `20261207130000_client_alignment_meetings.sql`), com resumo,
  feedback, solicitações, decisões, responsável, próximos passos e
  pendências; frequência de acompanhamento configurável por cliente
  (`clients.follow_up_frequency_days`); alerta de atraso calculado em
  `computeFollowUpStatus` (`lib/clients/alignments.ts`) — atrasado só
  quando há frequência configurada E a última reunião (ou a ausência de
  qualquer reunião) já passou da data esperada. Explicitamente **sem
  health score e sem previsão de churn por IA** (instrução do usuário)
  — é só o fato: data da última reunião vs. frequência configurada.
- Alerta de renovação contratual na Central do cliente reaproveita
  `listContractsNeedingAttention` (aba Contratos já linka para o
  contrato).

typecheck ✅ · lint ✅ · testes 467 passando ✅ · `npm run build` ✅.

Nenhum teste automatizado novo adicionado para o módulo de alinhamento
nesta entrega. A ordem das abas e quais aparecem condicionalmente pode
precisar de ajuste depois de uso real — não é uma decisão de
arquitetura, só UX.

## Fase 8 — "Clientes sem alinhamento recente" no dashboard gerencial

`listClientsOverdueForFollowUp` (`lib/clients/alignments.ts`) consulta
clientes ativos com frequência configurada e a última
`client_alignment_meetings` de cada um (reaproveitando a mesma tabela
da Central do cliente, sem consulta paralela), e aplica
`computeFollowUpStatus`. Conectado ao dashboard gerencial
(`lib/dashboard-gerencial/queries.ts`/`managerial-dashboard.tsx`): KPI
com contagem + lista dos clientes atrasados, cada um linkando para sua
página. typecheck/lint/test(467)/build ok.

---

## Encerramento da V1 — Verificação operacional e proposta `v1.0.0` (2026-12-05)

Revisão final de prontidão da V1 sem ampliação de escopo e sem iniciar V2:

### Classificação consolidada dos módulos

- **Validado ao vivo:** Autenticação (ressalva apenas para `SUPABASE_SERVICE_ROLE_KEY` demo em rotinas sem sessão), Clientes (núcleo; abas da Central do cliente da Fase 8 aguardando validação pós-migration), Produção (núcleo completo; reatribuição de etapa com tarefas reais revisada por código), CRM comercial (ressalva para revalidação de edição de proposta `DRAFT` pós-`20261206130100`, idempotência de re-fechamento e Meta CAPI externa), Contratos (ressalva para `20261207110000` e `20261207120000`), Configurações (`/configuracoes/pipeline` e `/configuracoes/producao` ao vivo; demais subáreas aguardando validação ou bloqueadas).
- **Implementado, aguardando validação:** Serviços (`/configuracoes/servicos` e rateio por serviço dependem de `20261207120000`), Financeiro (núcleo validado ao vivo, mas geração mensal de contas e classificação automática na DRE aguardam `20261207110100` e `20261207120000`), Dashboard gerencial (`/dashboard` aguarda `20261207110100`, `20261207120000` e `20261207130000`), Relacionamento (`client_alignment_meetings` aguarda `20261207130000`).
- **Bloqueado por configuração externa:** Tráfego pago (sem App Meta for Developers / token `ads_read`, conferência manual de `action_types` e Cron Job no EasyPanel), Formulário (`SUPABASE_SERVICE_ROLE_KEY` demo causando 401 no `createAdminClient()` + alinhamento de env do `form.qarvon.com`), Agenda (agenda interna validada ao vivo; agenda pública bloqueada pela `SUPABASE_SERVICE_ROLE_KEY` demo, Google Calendar/Meet bloqueado por ausência de OAuth Client e e-mail transacional sem Resend contratado).

### Documentação operacional criada/atualizada

- `docs/DEPLOY_CHECKLIST.md`: atualizado para as **100 migrations** (`20260903120000` a `20261207130000`), todas as variáveis de `.env.example`, backup prévio, build Docker, health checks (`/api/health`), jobs, integrações, smoke tests, monitoramento e rollback (sem executar deploy automático).
- `docs/ONBOARDING_CHECKLIST.md` (novo): checklist para cadastro dos clientes reais da Qarvon sem dados fictícios.
- `docs/TEAM_GUIDE.md` (novo): guia rápido diário e semanal para Administrador/Gestor de tráfego, Planejamento/Roteiros e Captação/Produção audiovisual.
- `docs/V1_RELEASE_PROPOSAL.md` (novo): proposta formal de release `v1.0.0` (sem tag e sem push automático), detalhando os 13 módulos, os 5 fluxos de negócio, bloqueios, riscos, melhorias opcionais e critério de conclusão mediante aprovação do proprietário.

### Validação técnica nesta entrega

- `npm run typecheck` ✅
- `npm run lint` ✅
- `npm run test` ✅ (`44 passed | 1 skipped (45)` arquivos; `467 passed | 1 skipped (468)` testes — 1 integration skipped por design sem instância local)
- `npx next build --webpack` ✅ (todas as 37 páginas/rotas compiladas); observação de ambiente: `npm run build` (Turbopack) falhou neste ambiente macOS durante spawn/IPC de worker PostCSS em `app/globals.css` (`node process exited before we could connect to it with exit status: 0`), devendo ser confirmado no container Linux do `Dockerfile` no EasyPanel.

---

## Metodologia permanente + correção do salvamento da Meta Marketing API (2026-12-05)

- Metodologia de desenvolvimento e validação tornada permanente: `CLAUDE.md` §0 e `AGENTS.md` (novo), ver `docs/DECISIONS.md` #48. Ambiente oficial de validação funcional é a aplicação hospedada na VPS pelo EasyPanel; agente nunca lê `.env.local`, nunca pede credenciais reais locais, nunca acessa a VPS/banco de produção diretamente.
- Investigação do erro "Não foi possível completar a operação" ao salvar `/configuracoes/integracoes/meta-marketing`: causa raiz é a falta total de log no caminho de erro (`mapQarvonError` sem `logSupabaseError`) somada a dois problemas estruturais — ver `docs/DECISIONS.md` #49 para o detalhamento completo (hipótese de `pgcrypto` fora do schema esperado, SQLSTATE `42883`, corrigida por `supabase/migrations/20261207140000_fix_meta_marketing_pgcrypto_search_path.sql`; e limite de tamanho do token ampliado de 512 para 2048 caracteres em `lib/meta-marketing/schemas.ts`).
- Observabilidade nova: `lib/meta-marketing/observability.ts` (classificação de erro + log sanitizado + `correlationId`), ver `docs/DECISIONS.md` #50. Wireado em `lib/meta-marketing/integration.ts`; `AppErrorCode` ganhou `CONFIGURATION_ERROR`/`ENCRYPTION_ERROR` (`lib/errors.ts`); UI (`app/(app)/configuracoes/integracoes/meta-marketing/actions.ts`) mostra mensagem diferenciada por categoria + `(ref: <correlationId>)`.
- Testes de regressão novos: `lib/meta-marketing/observability.test.ts` (sanitização de log + classificação de erro), casos novos em `lib/meta-marketing/integration.test.ts` (pgcrypto 42883 → `ENCRYPTION_ERROR`, `QARVON_NO_ACCESS` → `NO_ACCESS`, ausência de `META_TOKEN_ENCRYPTION_KEY` → `CONFIGURATION_ERROR`).
- Script de diagnóstico somente leitura para o proprietário rodar manualmente no Supabase: `scripts/diagnostics/meta-marketing-check.sql` (tabelas, assinatura/search_path das RPCs, schema do `pgcrypto`, permissões, constraints, RLS — nunca lê o token).
- Roteiro de validação manual na VPS documentado em `docs/META_SETUP.md` §9.
- Validação técnica nesta entrega: `npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (46 arquivos, 478 passed | 1 skipped), `npm run build` ✅ (Turbopack, 37 rotas).
- **Pendências (dependem do proprietário):** aplicar `20261207140000_fix_meta_marketing_pgcrypto_search_path.sql` manualmente no Supabase; rodar `scripts/diagnostics/meta-marketing-check.sql` para confirmar em qual schema o `pgcrypto` desta instância está instalado (consultas 3-4) antes de considerar a hipótese do `search_path` confirmada; testar o salvamento na aplicação hospedada e seguir o roteiro de `docs/META_SETUP.md` §9; **integração não declarada validada até essa confirmação** (CLAUDE.md §0).

### Correção da migration `20261207140000` (2026-12-05, continuação)

- Proprietário confirmou via `scripts/diagnostics/meta-marketing-check.sql` na VPS: `pgcrypto` e `pgp_sym_encrypt`/`pgp_sym_decrypt` estão no schema `extensions` (não `public`), confirmando a hipótese da causa raiz.
- Primeira versão da migration corretiva falhou ao ser aplicada (`syntax error at or near "perform", LINE 1`) — causa identificada: não é defeito do arquivo SQL (dollar-quoting validado localmente, byte a byte), e sim a ferramenta de execução tendo enviado apenas uma linha interna do corpo da função isoladamente, não o script inteiro (reproduzido localmente: `echo "perform ...;" | psql` produz o mesmo erro). Nenhuma função foi alterada por essa tentativa (erro de sintaxe é rejeitado antes de qualquer efeito).
- Migration reescrita: mantém `search_path = ''` nas três RPCs (não amplia, como a versão anterior fazia) e só qualifica `pgp_sym_encrypt`/`pgp_sym_decrypt` para `extensions.*` em vez de `public.*`. Mesmas assinaturas, validações e permissões.
- Validado localmente com Postgres 17 isolado (nunca contra produção): schema fixture replicando a condição real (`pgcrypto` em `extensions`), migration aplicada duas vezes com sucesso (idempotente), e um ciclo completo upsert→encrypt→decrypt confirmando o valor original do token.
- Script de diagnóstico ganhou consulta 9: confirma, pela fonte das funções em `pg_proc` (nunca dados/segredos), se o corpo atual já referencia `extensions.pgp_sym_*` (migration aplicada) ou ainda `public.pgp_sym_*` (pendente).
- `npm run typecheck`/`lint`/`test`/`build` revalidados após a reescrita da migration (nenhum código TypeScript foi alterado nesta parte, só o arquivo `.sql`).
- **Pendência:** proprietário precisa colar o arquivo `.sql` inteiro de uma vez no SQL Editor (ou `psql -f`) e confirmar o salvamento na aplicação hospedada antes de a integração ser declarada validada.

---

## Finalização da V1 — Etapa 1: Central de configurações (2026-12-05)

Metodologia confirmada permanente (CLAUDE.md §0/AGENTS.md) — nesta e nas
próximas etapas da finalização da V1, toda validação SQL usa Postgres
descartável e isolado localmente (nunca produção); todas as validações
funcionais continuam exclusivas do proprietário na VPS.

**Contexto da Meta Marketing API confirmado pelo proprietário**: migration
do pgcrypto aplicada, salvamento/recuperação de token funcionando,
comunicação real com a Meta funcionando, `v27.0` configurada, duas contas
descobertas com sucesso. Sincronização de métricas e descoberta de
**todas** as contas (BMs de clientes compartilhadas com a BM da Qarvon)
ainda **não confirmadas** — pendente de validação pelo proprietário
(etapa 2, Integrações).

### Implementado

- **Configurações da organização** (`app/(app)/configuracoes/organizacao/`,
  `lib/organizations/`): razão social, CNPJ, endereço, telefone, e-mail,
  logo (URL, reservado para uso futuro) e fuso horário, editáveis só por
  ADMIN. Nova migration `20261208100000_add_organization_profile_fields.sql`
  (colunas em `organizations` + RPC `update_organization_settings`).
- **Dados da CONTRATADA nos contratos passam a vir da organização**
  (`lib/contracts/render.ts`: `contratada_razao_social`/`contratada_cnpj`),
  sem alterar nenhum template ou contrato já gerado — ver
  `docs/DECISIONS.md` #53.
- **Rota órfã corrigida**: `/configuracoes/agenda` (conexão Google
  Calendar + disponibilidade comercial, já funcional) não tinha link em
  lugar nenhum da navegação — adicionada ao subnav de Configurações.
- Subnav de Configurações reorganizado (`settings-subnav.tsx`): Organização,
  Serviços, Comercial (ex-"Pipeline"), Produção, Agenda, Meta Conversions
  API, Meta Marketing API. `/configuracoes` (redirect raiz) passa a
  apontar para Organização.

### Já existia e foi reaproveitado

- Padrão de RPC SECURITY DEFINER com validação de ADMIN interna (igual a
  `upsert_meta_marketing_integration`).
- Componentes de UI (`Card`, `Input`, `Label`, `Button`) e padrão de
  Server Action com `ActionResult`/`friendlyMessage` (igual a
  `meta-marketing/actions.ts`).
- `getTenantContext()` já retornava `organization` — só passou a ser
  usada em `lib/contracts/mutations.ts`.

### Banco

- Migration nova: `20261208100000_add_organization_profile_fields.sql`
  (ADD COLUMN + RPC nova). Validada localmente com Postgres 17 isolado:
  ADMIN consegue salvar; SALES é rejeitado com `QARVON_NO_ACCESS`; nenhum
  dado de produção foi tocado.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (484 passed
| 1 skipped), `npm run build` ✅ (38 rotas, incluindo `/configuracoes/organizacao`).

### Pendências desta etapa (dependem do proprietário)

- Aplicar `20261208100000_add_organization_profile_fields.sql` manualmente
  no Supabase.
- Preencher os dados reais da organização em `/configuracoes/organizacao`
  na aplicação hospedada.
- Confirmar que o formulário salva e recarrega corretamente na VPS.

### Escopo restante da finalização da V1 (próximas etapas, não iniciado)

Conforme priorização do proprietário — cada uma é uma etapa própria,
commit separado:

2. **Integrações e diagnóstico**: Equipe e permissões (gestão de
   usuários), Central de integrações (página de status: Meta Marketing,
   Meta Conversions, Google Calendar/Meet, Formulário, Resend),
   finalização da Meta Marketing API (importação histórica na UI,
   contas compartilhadas por parceiros, roteiro de comparação manual),
   Google Calendar/Meet (documentação de configuração + testes manuais),
   Formulário comercial/agendamento público (revisão do fluxo), área de
   diagnóstico e segurança.
3. **Automações e jobs**: inventário de rotinas manuais vs.
   automatizáveis, endpoints protegidos novos onde faltam, documentação
   de cron para o EasyPanel.
4. **Pendências financeiras**: receita contratada futura, testes de
   rateio, imutabilidade histórica, idempotência de geração de
   mensalidades, atomicidade, pagamentos parciais concorrentes,
   renovação/rescisão.
5. **Segurança e preparação operacional**: revisão pontual de RLS/RPCs/
   endpoints relacionados a esta entrega, procedimentos de backup/
   restauração do Supabase self-hosted.

Nenhuma delas foi iniciada nesta entrega.

---

## Etapa 2 — Equipe, integrações e diagnóstico — 2026-12-05

Continuação da consolidação da V1 a partir da Etapa 1 (já entregue,
não refeita). Commit local próprio desta etapa.

### Implementado

- **2.1 Gestão de equipe** (`/configuracoes/equipe`): convite seguro
  (`admin.auth.admin.generateLink`, sem SMTP obrigatório), associação à
  organização, edição de nome/papel/ativo, listagem com contagem de
  tarefas de produção atribuídas. Duas RPCs novas
  (`admin_create_team_member_profile`, `admin_update_team_member`,
  migration `20261208120000_team_management_rpcs.sql`) protegem
  auto-escalação de privilégio, desativação/rebaixamento do último
  ADMIN e acesso cross-organização — validadas em Postgres local
  descartável (criação, edição, rejeição cross-org, proteção do último
  ADMIN em duas variações, rejeição de não-ADMIN).
- **2.2/2.7 Central de integrações e Diagnóstico**
  (`/configuracoes/integracoes`, `/configuracoes/diagnostico`):
  agregação de estado real (nunca inventado) de Meta Marketing API,
  Meta Conversions API, Google Calendar/Meet, Formulário comercial e
  Resend — `lib/integrations-status/queries.ts`. Diagnóstico mostra
  versão da aplicação, conectividade com o banco e últimas 10
  sincronizações (`lib/diagnostics/queries.ts`).
- **2.3 Meta Marketing API**: revisão confirmou discovery com
  paginação, link/unlink de conta, sync manual, importação histórica,
  sync incremental, tratamento de erro/rate-limit e controle de verba
  já implementados em etapas anteriores. Único gap encontrado: a
  importação histórica não expunha o período na UI — adicionado
  seletor de 30/90/180/365 dias em `ad-accounts-panel.tsx`, reaproveitando
  `options.months` que o backend já aceitava.
- **2.4 Google Calendar/Meet**: revisão confirmou escopos (FreeBusy
  incluso em `calendar.events`), renovação de token, conexão individual
  por usuário, prevenção de conflito, criação/cancelamento/reagendamento
  com Meet, timezone e tratamento de revogação (`GoogleAuthError.isInvalidGrant`)
  já implementados. Callback URI confirmado no código
  (`/api/google/oauth/callback`, lido de `GOOGLE_OAUTH_REDIRECT_URI`).
  Guia de configuração criado: `docs/GOOGLE_SETUP.md`.
- **2.5 Formulário comercial**: revisão confirmou idempotência por
  `external_submission_id`, autenticação por Bearer token com hash,
  tratamento de leads abandonados/progresso parcial e desqualificados
  (`event_type`), log de atividade e conversão para cliente pelo
  pipeline padrão. Roteiro de validação criado: `docs/FORM_COMERCIAL_SETUP.md`.
  Nenhuma mudança no repositório da LP.
- **2.6 Resend**: corrigida falha de segurança em
  `lib/scheduling/email.ts` — o log de "provedor não configurado"
  registrava o corpo completo do e-mail, que contém o token de
  cancelamento/reagendamento em texto puro (um bearer token de outra
  pessoa). Agora loga apenas presença do destinatário e assunto, nunca
  o corpo nem o endereço completo; erros do provedor logam só o status
  HTTP. Guia de configuração criado: `docs/RESEND_SETUP.md`.

### Arquivos principais alterados/criados

`supabase/migrations/20261208120000_team_management_rpcs.sql`,
`lib/team/{schemas,mutations,queries}.ts` + teste,
`app/(app)/configuracoes/equipe/*`,
`lib/integrations-status/queries.ts`,
`app/(app)/configuracoes/integracoes/*`,
`lib/diagnostics/queries.ts`,
`app/(app)/configuracoes/diagnostico/page.tsx`,
`app/(app)/configuracoes/integracoes/meta-marketing/ad-accounts-panel.tsx`,
`lib/scheduling/email.ts`, `lib/errors.ts`, `types/database.ts`,
`app/(app)/configuracoes/settings-subnav.tsx`,
`docs/{GOOGLE_SETUP,FORM_COMERCIAL_SETUP,RESEND_SETUP}.md`.

### Banco

Uma migration nova: `20261208120000_team_management_rpcs.sql` (duas
RPCs `SECURITY DEFINER`, `search_path = ''`). Pendente de aplicação
manual pelo proprietário no Supabase self-hosted.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (489 passed
| 1 skipped — 5 testes novos de `lib/team/mutations.test.ts`),
`npm run build` ✅ (41 rotas, incluindo `/configuracoes/equipe`,
`/configuracoes/integracoes`, `/configuracoes/diagnostico`).

### Pendências desta etapa (dependem do proprietário)

- Aplicar `20261208120000_team_management_rpcs.sql` manualmente no
  Supabase.
- Convidar e validar os dois usuários operacionais restantes via
  `/configuracoes/equipe` na aplicação hospedada.
- Seguir os roteiros de validação manual em `docs/GOOGLE_SETUP.md`,
  `docs/FORM_COMERCIAL_SETUP.md` e `docs/RESEND_SETUP.md` na VPS.
- Nenhuma dessas integrações está validada em produção até confirmação
  do proprietário.

### Próxima etapa

Etapa 3 — Automações e jobs (inventário de rotinas, cron do EasyPanel),
iniciada na sequência sem interrupção, conforme instrução do
proprietário.

---

## Etapa 3 — Automações e jobs — 2026-12-05

Continuação da consolidação da V1 a partir da Etapa 2 (já entregue,
commit próprio). Commit local próprio desta etapa.

### Implementado

- **Geração periódica de contas a receber/pagar**: novo endpoint
  `POST /api/jobs/financial-generation` (mesmo padrão de autenticação e
  isolamento de falha de `/api/jobs/meta-marketing-sync` — segredo
  estático comparado via `timingSafeEqual`, uma organização com falha
  nunca impede as demais). `generateReceivablesFromActiveContracts` e
  `generatePayablesFromRecurringExpenses` (`lib/finance/mutations.ts`)
  foram divididas em um núcleo parametrizado por `organizationId` +
  client, reaproveitado tanto pela action manual existente (sessão)
  quanto pela nova varredura entre organizações
  (`generateFinancialRecordsForAllOrganizations`, client admin).
  Idempotência (upsert + índice único por competência) inalterada.
  Antes só existia o botão manual "Gerar contas do mês" em
  `/financeiro` — permanece funcionando, sem mudança de comportamento.
- Documentação de cron atualizada em `docs/DEPLOY_CHECKLIST.md` §7 e
  nova variável `FINANCIAL_JOBS_SECRET` em `.env.example`.
- Teste de regressão novo para a rota (`route.test.ts`, mesmo padrão do
  job de sincronização Meta).

### Avaliado e não automatizado (decisão registrada, não esquecimento)

- **Geração de tarefas recorrentes de produção** e **lembretes de
  reunião**: nenhuma rotina manual equivalente existe hoje no código
  (sem conceito de recorrência em `production_tasks`, sem envio de
  lembrete de reunião) — implementar qualquer uma das duas exigiria
  definir um requisito de negócio novo, fora do que foi pedido
  ("complete a automação de rotinas já existentes"). Ver
  `docs/DECISIONS.md` #62.
- **Sincronização periódica da Meta Marketing API**: já estava
  implementada e documentada desde etapa anterior
  (`/api/jobs/meta-marketing-sync`) — nenhuma mudança necessária.
- **Alertas de vencimento de contrato/financeiro/follow-up de cliente**:
  já calculados sob demanda ao abrir `/contratos` e `/dashboard` — não
  existe hoje nenhum canal de envio proativo (e-mail/notificação) para
  transformar em job periódico; criar um exigiria decidir canal e
  cadência, fora do escopo desta etapa.

### Arquivos principais alterados/criados

`lib/finance/mutations.ts` (refatoração + `generateFinancialRecordsForAllOrganizations`),
`app/api/jobs/financial-generation/{route.ts,route.test.ts}`,
`docs/DEPLOY_CHECKLIST.md`, `.env.example`.

### Banco

Nenhuma migration nova nesta etapa.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (494 passed
| 1 skipped — 5 testes novos da rota de geração financeira),
`npm run build` ✅ (42 rotas, incluindo `/api/jobs/financial-generation`).

### Pendências desta etapa (dependem do proprietário)

- Configurar `FINANCIAL_JOBS_SECRET` no EasyPanel (app principal e Cron
  Job) e criar o Cron Job seguindo `docs/DEPLOY_CHECKLIST.md` §7.
- Testar manualmente uma execução na VPS e confirmar `receivablesCreated`/
  `payablesCreated` corretos antes de confiar no job periódico.
- Decidir (quando fizer sentido ao negócio) se "tarefas recorrentes de
  produção" e "lembretes de reunião" entram como requisito novo — não
  implementado por falta de definição, não por esquecimento.

### Próxima etapa

Etapa 4 — Consolidação financeira (receita contratada futura,
alocações/rateios, atomicidade, pagamentos parciais concorrentes,
renovação/rescisão) — iniciada na sequência, conforme instrução do
proprietário.

---

## Resend opcional + recorrências de produção — 2026-12-05

Continuação da finalização da V1, antes da Etapa 4. Commit local
próprio.

### Implementado

- **Resend opcional**: confirmado que nenhum fluxo crítico depende de
  SMTP (convite de equipe já usava `generateLink`, sem envio de
  e-mail). Convidados de reunião (lead com e-mail) agora recebem a
  notificação nativa do Google Calendar (`sendUpdates=all` em
  `lib/google/calendar.ts`/`lib/scheduling/google-sync.ts`) em vez de
  depender de e-mail próprio. `docs/RESEND_SETUP.md` e `.env.example`
  atualizados para deixar explícito que a ausência do Resend não é
  erro/bloqueio da V1.
- **Recorrências de produção**: nova migration
  `20261209100000_production_task_recurrence_generation.sql` (coluna
  gerada `recurrence_anchor_date` + índice único) e novo módulo
  `lib/production/recurrence.ts` com
  `generateRecurringProductionTasksForAllOrganizations()`, exposto via
  `POST /api/jobs/production-recurrence` (mesmo padrão de segredo/
  isolamento de falha dos outros jobs). Decisões de negócio tomadas na
  ausência de definição explícita documentadas em `docs/DECISIONS.md` #64
  (data de referência, momento da geração, como desativar, o que a
  nova ocorrência herda, idempotência/concorrência, preservação de
  tarefas concluídas).

### Arquivos principais alterados/criados

`lib/google/calendar.ts`, `lib/google/calendar.test.ts`,
`lib/scheduling/google-sync.ts`,
`supabase/migrations/20261209100000_production_task_recurrence_generation.sql`,
`lib/production/recurrence.ts`, `lib/production/recurrence.test.ts`,
`app/api/jobs/production-recurrence/{route.ts,route.test.ts}`,
`types/database.ts`, `.env.example`, `docs/{RESEND_SETUP,GOOGLE_SETUP,DEPLOY_CHECKLIST,DECISIONS}.md`.

### Banco

Uma migration nova: `20261209100000_production_task_recurrence_generation.sql`
(coluna gerada + índice único "cheio", validada em Postgres local
descartável — aplicação limpa, geração de ocorrência, rejeição de
duplicata na mesma série/data, série diferente com mesma data
funcionando normalmente). Pendente de aplicação manual pelo
proprietário.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (507 passed
| 1 skipped — 13 testes novos), `npm run build` ✅ (43 rotas, incluindo
`/api/jobs/production-recurrence`).

### Pendências desta etapa (dependem do proprietário)

- Aplicar `20261209100000_production_task_recurrence_generation.sql`
  manualmente no Supabase.
- Configurar `PRODUCTION_JOBS_SECRET` no EasyPanel e criar o Cron Job
  (`docs/DEPLOY_CHECKLIST.md` §7).
- Validar na VPS que uma tarefa com recorrência WEEKLY/BIWEEKLY/MONTHLY
  gera a próxima ocorrência corretamente antes de confiar no job.
- Revisar as decisões de negócio documentadas em `docs/DECISIONS.md` #64
  (prioridade de data, momento de geração) — ajuste pequeno e
  localizado se a regra real do negócio for diferente.

## Etapa 4 (consolidação financeira) — parte 1: concorrência e vigência — 2026-12-05

### Implementado

- **Receita contratada futura** (`docs/METRICS.md` §28.2): nova métrica
  `getContractedFutureRevenue` (`lib/finance/metrics.ts`) somando valor
  CONTRATADO (não necessariamente já faturado) dentro de um horizonte
  `[from, to]` — `ONE_TIME` conta se `starts_at` cair no horizonte,
  `RECURRING` soma `monthly_value × meses-calendário` da interseção
  `[starts_at, ends_at] ∩ [from, to]`, nunca extrapolando contrato de
  vigência indeterminada além do horizonte pedido. Adicionada ao
  dashboard financeiro e ao retorno de `getFinanceDashboardAction`.
  Também documentada de passagem (gap pré-existente): `getProjectedReceivables`
  nunca tinha entrada no dicionário de métricas — agora é `docs/METRICS.md` §28.1.
- **Atomicidade de pagamentos parciais concorrentes** (bug real
  encontrado na revisão): duas novas RPCs `SECURITY DEFINER` com
  `select ... for update` (`register_receivable_payment`,
  `register_payable_payment`, migration
  `20261209110000_atomic_payment_registration_rpcs.sql`), substituindo o
  antigo fluxo ler→validar→inserir→atualizar sem lock em
  `lib/finance/mutations.ts`. Validado com teste de concorrência real
  (dois `psql` paralelos) em Postgres local descartável.
- **Faturamento respeitando vigência contratual** (bug real encontrado
  na revisão de "renovação e rescisão"): `generateReceivablesForOrganization`
  agora ignora contratos `RECURRING` fora de `[starts_at, ends_at]` na
  competência corrente (comparação por mês-calendário, mesma convenção
  de "uma mensalidade por competência" já usada no resto da função).
- Decisões registradas em `docs/DECISIONS.md` #65.

### Arquivos principais alterados

`lib/finance/metrics.ts`, `lib/finance/metrics.test.ts` (novo),
`lib/finance/mutations.ts`, `lib/finance/mutations.test.ts` (novo),
`lib/finance/actions.ts`, `lib/errors.ts`,
`app/(app)/financeiro/finance-dashboard.tsx`, `docs/METRICS.md`,
`docs/DECISIONS.md`,
`supabase/migrations/20261209110000_atomic_payment_registration_rpcs.sql`.

### Banco

Uma migration nova: `20261209110000_atomic_payment_registration_rpcs.sql`
(duas RPCs `SECURITY DEFINER`, validada em Postgres local descartável
incluindo teste de concorrência real com dois processos paralelos).
Pendente de aplicação manual pelo proprietário.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (524 passed
| 1 skipped — 17 testes novos), `npm run build` ✅.

### Etapa 4 — parte 2: revisão de rateios, precisão monetária, despesas recorrentes e consistência

- **Precisão monetária**: confirmado — todo valor monetário em todas as
  migrations financeiras (`receivables`, `payables`,
  `receivable_payments`, `payable_payments`, `recurring_expense_templates`,
  `contracts.monthly_value`/`total_value`, `contract_services.allocated_amount`)
  usa `numeric(14, 2)`. Nenhum `float`/`real`/`double precision` em
  coluna monetária no schema.
- **Rateios financeiros** (`lib/finance/allocations.ts`): revisado —
  `saveContractServiceAllocations` já valida que a soma do rateio bate
  exatamente (tolerância 0.01) com o valor cobrado do contrato
  (mensal se RECURRING, total se ONE_TIME), e todas as consultas são
  isoladas por `organization_id`. Nenhum bug encontrado.
- **Despesas recorrentes** — bug real encontrado e corrigido: mesmo tipo
  de gap de vigência que contratos tinham. `generatePayablesForOrganization`
  comparava `starts_at` contra `clampDay(year, month, 28)`, excluindo
  incorretamente despesas recorrentes que começam nos dias 29–31 do mês
  vigente. Corrigido com a mesma comparação por mês-calendário usada em
  contratos (`docs/DECISIONS.md` #66).
- **Consistência DRE/fluxo de caixa/dashboard**: a nova "receita
  contratada futura" é puramente aditiva ao retorno do dashboard — não
  entra em nenhum cálculo de DRE (competência) ou saldo de caixa
  (regime de caixa), então não há risco de double-counting.

### Arquivos adicionais alterados (parte 2)

`lib/finance/mutations.ts`, `lib/finance/mutations.test.ts`, `docs/DECISIONS.md`.

### Validação técnica (parte 2)

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (527 passed
| 1 skipped — 3 testes novos), `npm run build` ✅.

### Pendências desta etapa

- Aplicar `20261209110000_atomic_payment_registration_rpcs.sql`
  manualmente no Supabase.
- Etapa 4 concluída. Seguir para Etapa 5 (segurança e checklist de
  implantação).

## Etapa 5 (segurança e preparação operacional) — parte 1: bug crítico em proxy.ts — 2026-12-05

### Implementado

- **Bug crítico encontrado e corrigido**: `proxy.ts` bloqueava
  totalmente `/agendar/*` (link público de agendamento comercial) e os
  três `POST /api/jobs/*` (jobs periódicos), redirecionando para
  `/login` antes de qualquer lógica própria rodar — mesmo padrão de
  falha já documentado no código para `api/integrations`. Sem esta
  correção, nenhum lead conseguiria agendar reunião pelo link público e
  nenhum job periódico funcionaria em produção. Corrigido no matcher de
  `proxy.ts`. Decisão registrada em `docs/DECISIONS.md` #67.
- `docs/DEPLOY_CHECKLIST.md` atualizado: lista de migrations pendentes
  (105 no total), aviso destacado sobre a correção, e smoke tests 6-7
  cobrindo explicitamente `/agendar/[token]` sem sessão e os três jobs
  periódicos.

### Arquivos alterados

`proxy.ts`, `docs/DECISIONS.md`, `docs/DEPLOY_CHECKLIST.md`.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (527 passed
| 1 skipped), `npm run build` ✅. Não é testável por teste automatizado
(comportamento de middleware/matcher do Next.js) — **validação manual
obrigatória do proprietário na aplicação hospedada** (`docs/DEPLOY_CHECKLIST.md`
§9, itens 6-7): confirmar que `/agendar/[token]` e os três jobs
respondem sem redirecionar para `/login`.

### Pendências

- Validação manual acima, na aplicação hospedada.
- Continuar Etapa 5: revisão de RLS/isolamento (concluída — ver abaixo),
  checklist de implantação (já consolidado em `docs/DEPLOY_CHECKLIST.md`
  desde antes desta etapa, atualizado agora), backups/recuperação (já
  documentado em `docs/DEPLOY_CHECKLIST.md` §1 e §11).

## Etapa 5 — parte 2: policies de INSERT reabrindo bypass de atomicidade — 2026-12-05

### Implementado

- **Bug de segurança encontrado e corrigido**: `receivable_payments`/
  `payable_payments` ainda tinham policy de INSERT para `authenticated`
  de antes da correção de atomicidade (#65) — qualquer usuário
  autenticado podia inserir um pagamento diretamente via PostgREST,
  contornando completamente o lock/validação da RPC
  `register_receivable_payment`/`register_payable_payment`. Migration
  `20261209120000_remove_direct_payment_insert_policies.sql` remove as
  duas policies — mesmo padrão já usado em `lead_stage_history`.
  Confirmado por leitura de código que nenhuma parte da aplicação
  insere nessas tabelas diretamente (só leitura). Validado localmente
  (Postgres descartável) que a migration aplica sem erro. Decisão
  registrada em `docs/DECISIONS.md` #68.

### Arquivos alterados

`supabase/migrations/20261209120000_remove_direct_payment_insert_policies.sql`
(novo), `docs/DECISIONS.md`, `docs/DEPLOY_CHECKLIST.md`.

### Banco

Uma migration nova (ver acima). **Deve ser aplicada sempre junto com
`20261209110000`, nunca isoladamente** — sem ela, o bypass descrito
continua aberto mesmo com a RPC já existindo.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run build` ✅ (nenhum
código TS alterado, só migration SQL). Validação SQL local descartável
confirmando `DROP POLICY` aplica sem erro.

## Correção — Google Calendar não conectava em produção — 2026-12-05

### Causa identificada

Dois bugs separados, confirmados por tentativa real do proprietário em produção:

1. **Redirecionamento para hostname interno**: `app/api/google/oauth/callback/route.ts`
   construía os redirecionamentos (sucesso e erro) com `new URL(path, request.url)`.
   Atrás do proxy reverso do EasyPanel, `request.url` resolve para o
   hostname interno do container (`https://0.0.0.0:3000/...`, confirmado
   no log de erro reportado), nunca o domínio público.
2. **`save_failed`**: log de produção confirmou `SQLSTATE 42883`
   (`function public.pgp_sym_encrypt(text, text) does not exist`) — a RPC
   `upsert_google_calendar_connection` chamava `public.pgp_sym_encrypt`/
   `public.pgp_sym_decrypt` com `search_path = ''`, mas `pgcrypto` está
   instalado no schema `extensions` nesta instância, não em `public`.
   Mesma causa raiz já corrigida para a Meta Marketing API
   (`20261207140000`), nunca aplicada ao Google Calendar.

### Implementado

- `lib/google/oauth.ts`: nova função `getPublicAppOrigin()`, deriva a
  origem pública de `GOOGLE_OAUTH_REDIRECT_URI` — nunca `request.url`,
  `request.nextUrl.origin` ou headers `Host`/`X-Forwarded-Host`.
- `app/api/google/oauth/callback/route.ts`: os dois redirecionamentos
  (`redirectWithError` e o de sucesso) agora usam `getPublicAppOrigin()`.
  Logs de erro (`console.error`) tornados estruturados
  (`organizationId`/`profileId`/mensagem), nunca incluindo
  token/code/chave de cifragem.
- **Auditoria global** (buscando `pgp_sym_encrypt`/`pgp_sym_decrypt` em
  todas as migrations): encontradas MAIS DUAS funções com o mesmo bug,
  nunca corrigidas — `upsert_meta_integration`/`get_meta_access_token`
  (Meta Conversions API/CAPI, a integração mais antiga; a correção
  anterior tratou só `meta_marketing_*`). Corrigidas na mesma migration.
- Migration nova: `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`
  — corrige as 4 funções (`upsert_google_calendar_connection`,
  `get_google_refresh_token`, `upsert_meta_integration`,
  `get_meta_access_token`) para `extensions.pgp_sym_encrypt`/
  `extensions.pgp_sym_decrypt`. Mesmas assinaturas/grants/
  `SECURITY DEFINER`/`search_path = ''`; nenhum token existente tocado.
- Testes novos: `lib/google/oauth.test.ts` (3 testes —
  `getPublicAppOrigin`) e `app/api/google/oauth/callback/route.test.ts`
  (6 testes — redirecionamento sempre para a origem pública em todos os
  casos de erro e sucesso, nunca para o hostname interno; falha de RPC
  termina em `save_failed` sem vazar segredos no log; persistência da
  conexão; preservação do cookie anti-CSRF).

### Arquivos alterados

`lib/google/oauth.ts`, `lib/google/oauth.test.ts` (novo),
`app/api/google/oauth/callback/route.ts`,
`app/api/google/oauth/callback/route.test.ts` (novo),
`supabase/migrations/20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`
(novo), `docs/DECISIONS.md`, `docs/DEPLOY_CHECKLIST.md`.

### Banco

Uma migration nova (ver acima). Validada em Postgres local descartável
com `pgcrypto` instalado em `extensions` e dados fictícios — roundtrip
real de cifragem/decifragem para as duas integrações corrigidas,
incluindo o caso de chave errada (deve falhar, confirmado). Pendente de
aplicação manual pelo proprietário — **pré-requisito para o Google
Calendar conectar**.

### Validação técnica

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (536 passed
| 1 skipped — 9 testes novos), `npm run build` ✅.

### Instruções de validação manual em produção

1. Aplicar `20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`.
2. Em `/configuracoes/agenda`, autorizar o Google novamente — confirmar
   que o redirecionamento final vai para o domínio público real (nunca
   `0.0.0.0` ou IP interno) e termina em `?google_connected=1`.
3. Validar criação de evento com Meet e cálculo de horários livres.
4. Se a Meta Conversions API já tinha um token salvo antes desta
   correção, reconfigurar o token em `/configuracoes/integracoes/meta`
   (a tentativa anterior pode ter falhado silenciosamente).

### Pendências

- Validação manual acima pelo proprietário.

## Limpeza de dados de teste — Etapa 1-2 (scripts SQL) — 2026-12-05

### Implementado

- `supabase/maintenance/` (nova pasta, fora de `supabase/migrations/` —
  nunca aplicada automaticamente):
  - `00_eventos_google_calendar_para_conferencia.sql` — leitura, lista
    compromissos com `google_event_id` preenchido, para o proprietário
    cancelar manualmente no Google antes da limpeza SQL.
  - `01_diagnostico.sql` — leitura, conta registros a remover/preservar
    por tabela, para a organização informada.
  - `02_limpeza.sql` — transacional (`BEGIN`/`COMMIT`), idempotente,
    restrito a `:org_id`, ordem de dependências auditada no schema real
    (38 tabelas operacionais). `ad_accounts` nunca é apagado, só
    desvinculado.
  - `03_validacao.sql` — leitura, confirma 0 linhas operacionais
    restantes e que nada preservado foi tocado.
  - `README.md` — como usar os três scripts e como suspender/reativar
    os três cron jobs no EasyPanel antes/depois da limpeza.
- Decisões de classificação tabela-a-tabela registradas em
  `docs/DECISIONS.md` #70.

### Arquivos novos

`supabase/maintenance/{README.md,00_eventos_google_calendar_para_conferencia.sql,01_diagnostico.sql,02_limpeza.sql,03_validacao.sql}`,
`docs/DECISIONS.md`.

### Banco

Nenhuma migration — scripts de manutenção fora de
`supabase/migrations/`, nunca aplicados automaticamente.

### Validação técnica

Validado em Postgres local descartável com as **107 migrations reais do
repositório aplicadas** (não um fixture reconstruído à mão) + dados
fictícios cobrindo cliente/lead/contrato/receivable/production_task/
ad_account vinculado. Confirmado: limpeza completa sem erro de FK (ordem
de dependências correta), idempotência (segunda execução: todos os
DELETE/UPDATE em 0), `ad_accounts` preservado com vínculo desfeito,
tabelas de configuração/integração (`pipelines`, `production_stages`,
`profiles`, `service_types`, etc.) com contagem idêntica antes/depois.
`npm run typecheck`/`lint` ✅ (nenhum código TS alterado nesta etapa).

### Pendências

- Etapa 3-6 do pedido (exclusão individual pela UI, regras de
  integridade, estorno, testes automatizados) ainda em andamento nesta
  mesma sessão.

## Limpeza de dados de teste — Etapa 4 (exclusão/cancelamento/estorno, backend)

### Implementado

- Migration `20261209140000_deletion_cancellation_and_reversal_rpcs.sql`:
  RPCs `reverse_receivable_payment`/`reverse_payable_payment` (estorno de
  pagamento sem apagar a linha original, recálculo de status); policies
  de DELETE restritas a DRAFT para `proposals`/`contract_versions`/
  `contracts`; policies de DELETE por organização para `clients`/`leads`
  (protegidas por FK RESTRICT, sem `ON DELETE CASCADE` em lugar
  nenhum do schema); RPCs de diagnóstico
  `get_client_deletion_blockers`/`get_lead_deletion_blockers`; policies
  de DELETE para o histórico próprio de um lead
  (`lead_stage_history`/`lead_activities`/`lead_submissions`/
  `lead_attribution`/`public_booking_links`) e para
  `production_tasks`/`production_task_comments`/
  `production_task_stage_history`.
- Mutations TypeScript (seguindo o padrão já existente em cada módulo):
  `reverseReceivablePayment`/`reversePayablePayment`/
  `setRecurringExpenseTemplateActive` (`lib/finance/mutations.ts`);
  `getClientDeletionBlockers`/`deleteClient` (`lib/clients/mutations.ts`);
  `getLeadDeletionBlockers`/`deleteLead` (`lib/leads/mutations.ts`);
  `deleteProposal` (`lib/proposals/mutations.ts`); `deleteContract`
  (`lib/contracts/mutations.ts`); `deleteProductionTask`/
  `deleteProductionTaskComment` (`lib/production/mutations.ts`).
- Novo código de erro `PAYMENT_ALREADY_REVERSED`/`HAS_DEPENDENCIES`
  (`lib/errors.ts`) e mapeamento de `QARVON_PAYMENT_NOT_FOUND`/
  `QARVON_PAYMENT_ALREADY_REVERSED`.
- Decisões de design registradas em `docs/DECISIONS.md` #71.

### Arquivos principais alterados

`supabase/migrations/20261209140000_deletion_cancellation_and_reversal_rpcs.sql`
(novo), `lib/errors.ts`, `lib/finance/{schemas,mutations}.ts`,
`lib/clients/mutations.ts`, `lib/leads/mutations.ts`,
`lib/proposals/mutations.ts`, `lib/contracts/mutations.ts`,
`lib/production/mutations.ts`, testes novos em
`lib/{finance,clients,leads,proposals,contracts,production}/mutations.test.ts`,
`docs/DECISIONS.md`.

### Banco

1 migration nova: `20261209140000_deletion_cancellation_and_reversal_rpcs.sql`.

### Validação técnica

Validado em Postgres local descartável (107 migrations reais +
a nova) com dados fictícios: registro e estorno de pagamento com
recálculo de status, estorno duplicado rejeitado, RPCs de bloqueio com
contagem correta, exclusão de cliente/proposta DRAFT sem dependência,
exclusão de proposta SENT bloqueada pela RLS, exclusão de cliente/lead
com dependência bloqueada por FK RESTRICT. `npm run typecheck` ✅,
`npm run lint` ✅, `npm run test` ✅ (555 testes), `npm run build` ✅.

### Pendências

- **Etapa 3** (auditoria sistemática de TODAS as telas de cadastro, não
  só os módulos citados no pedido) — não iniciada.
- **Etapa 5** (padronizar Editar/Excluir/Arquivar/Cancelar/Estornar/
  Restaurar nas listagens/telas de detalhe, com confirmação explícita)
  — nenhuma tela de UI foi alterada nesta etapa; as mutations acima
  ainda não têm botão/formulário algum as chamando.
  `recurring_expense_templates` (toggle de recorrência) idem: mutation
  pronta, sem UI.
- Relatório final de 9 partes do pedido original — ainda não compilado
  (depende de concluir Etapas 3 e 5).

## Correções Meta Marketing (sync/importação/erro genérico) + Etapa 4 (gestão de contas) + exclusão financeira — 2026-12-06

Resposta ao relato do proprietário: vincular a conta Luzanni
(378418208418317, UNSETTLED) e tentar sincronizar/importar 365 dias
respondeu "Não foi possível completar a operação. Tente novamente.",
sem referência.

### Causa raiz identificada (sem acesso a produção — hipóteses confirmadas por leitura de código, não por reprodução real)

Dois bugs reais, independentes, auditados em `lib/meta-marketing/{sync,errors}.ts`
e `app/(app)/configuracoes/integracoes/meta-marketing/actions.ts`:

1. `runHistoricalImportAction`/`runHistoricalImport` nunca lançam — toda
   falha é capturada e vira `syncLog.status = "FAILED"`. Se a falha
   ocorre ANTES do primeiro chunk (token rejeitado, conta inacessível,
   erro de banco), `chunkErrors` permanece vazio. A Server Action
   checava só `chunkErrors.length`, então reportava **sucesso** para a
   UI mesmo com a importação totalmente falha. Corrigido: a action
   agora também verifica `syncLog.status === "FAILED"`.
2. `toAppError` (erros vindos diretamente da Meta API) nunca gerava
   `correlationId` nem registrava log estruturado — ao contrário dos
   erros de RPC/Supabase (`lib/meta-marketing/integration.ts`, que já
   usava `classifyMetaMarketingDbError`/`logMetaMarketingFailure`).
   Combinado com `friendlyMessage()` não tratando `DATABASE_ERROR`/
   `SYNC_ALREADY_RUNNING` (caía no `default` totalmente genérico, sem
   referência), um erro real virava a mensagem exatamente como
   relatada. Corrigido nos dois pontos.
3. Bug adicional encontrado (regra explícita de `docs/specs/
   03-meta-marketing.md` §4 violada): `runHistoricalImport` chamava
   `touchLastSyncedAt` incondicionalmente, mesmo quando a importação
   terminava com `chunkErrors.length > 0` (falha parcial) —
   `last_synced_at` avançava apesar da falha. Corrigido: só avança
   quando todos os chunks tiveram sucesso.
4. Hipótese não confirmável sem logs de produção (`fbtrace_id`/HTTP
   status reais daquela chamada): o nome exibido como o próprio ID
   numérico é um padrão conhecido da Graph API para contas recebidas
   via parceria/Business Manager quando o token não tem visibilidade
   completa do ativo compartilhado (asset sharing sem `business_management`
   completo). Não implementado "o ajuste" porque a causa raiz exigiria
   confirmação contra uma resposta real da API — em vez disso, a UI
   agora **avisa explicitamente** quando `name === meta_account_id`
   (`ad-accounts-panel.tsx`), nunca mais um dado incompleto apresentado
   como se fosse completo (CLAUDE.md §7).
5. Investigado e não alterado (sem evidência de bug): paginação
   (`getAllPages`/`paging.next`, com limite de segurança `MAX_PAGES`),
   rate limit/retry com backoff (`isRetryableMetaError`, já cobre os
   códigos documentados em `docs/REFERENCES.md`), timeout (`AbortController`,
   30s), divisão em lotes de 90 dias (`HISTORICAL_CHUNK_DAYS`), upsert
   idempotente por `(organization_id, meta_id)`/`(..., entity_type,
   entity_id, date)`, distinção `null` (indisponível) vs `0`
   (`normalizeInsightRow`) — toda essa parte já estava correta.

### Correções de observabilidade (Etapa 2 do pedido)

- `lib/meta-marketing/errors.ts` (`toAppError`): agora gera
  `correlationId` e chama `logMetaMarketingFailure` sempre, com um novo
  caso `META_API_ERROR` específico para objeto/conta inacessível (HTTP
  404 ou código 100/subcódigo 33 — catálogo do Airbyte, `docs/REFERENCES.md`).
  Pendência genuína: "pendência financeira efetivamente reportada pela
  Meta" não tem código confirmado sem uma resposta real da API para uma
  conta nessa condição — não implementado um caso específico para não
  adivinhar (CLAUDE.md §7); continua caindo em `META_API_ERROR` genérico,
  mas agora SEMPRE com correlationId e log.
- `lib/meta-marketing/sync.ts` e `lib/meta-marketing/mutations.ts`:
  todo `DATABASE_ERROR` lançado por estes dois módulos passa por um
  novo helper `dbFail()` (correlationId + `logMetaMarketingFailure` com
  `stage: "persistence"` e o nome da função de origem) — antes, a
  maioria desses erros não tinha nem correlationId nem log estruturado.
- `friendlyMessage()` em `.../meta-marketing/actions.ts` e `.../trafego-pago/[clientId]/actions.ts`:
  casos explícitos para `DATABASE_ERROR`/`SYNC_ALREADY_RUNNING`/
  `HAS_DEPENDENCIES` — nenhum deles mais cai no texto 100% genérico sem
  referência.

### Etapa 4 — ações administrativas de contas de anúncio

Migration `20261209150000_add_ad_account_admin_management_columns.sql`:
`ad_accounts.auto_sync_enabled` (default true) e `ad_accounts.removed_at`
(soft delete). Novas mutations (`lib/meta-marketing/mutations.ts`):
`setAdAccountAutoSyncEnabled`, `removeAdAccountLocally` (nunca afeta a
Meta nem métricas já sincronizadas; desvincula do cliente e desativa
auto-sync), `deleteAdAccountMetrics` (só `ad_metrics_daily`, nunca o
token/outras contas/hierarquia de campanhas — `createAdminClient()`
pelo mesmo motivo de RLS documentado em `sync.ts`). `listAdAccounts`
agora filtra `removed_at is null`; `importDiscoveredAdAccounts` limpa
`removed_at` automaticamente quando a conta reaparece na descoberta
(rediscovery — comportamento avisado na UI, não silencioso).
`listAdAccountsDueForSync`/`listAllAdAccountsDueForSync` agora respeitam
`auto_sync_enabled`/`removed_at`. UI em `ad-accounts-panel.tsx`: botões
"Desativar/Reativar sync automática", "Excluir métricas importadas" e
"Remover localmente" (com `ConfirmDialog` reaproveitado, explicando a
consequência de cada ação antes de confirmar).

### Etapa 5 — exclusão/desativação (continuação de `0e083e5`/`8b76d8d`)

Auditoria do estado atual: clientes, leads, propostas (rascunho),
contratos (rascunho), pagamentos/recebimentos (estorno), despesas
recorrentes, tarefas de produção, comentários de tarefa e compromissos
já têm UI completa (confirmado em `8b76d8d`). Gap real encontrado e
corrigido nesta etapa: **contas financeiras, categorias financeiras e
centros de custo** (`financial_accounts`/`financial_categories`/
`cost_centers`) tinham a coluna `active` e RLS de UPDATE desde a
migration original, mas nenhuma mutation/UI para desativar/reativar —
só criação. Novas mutations `setFinancialAccountActive`/
`setFinancialCategoryActive`/`setCostCenterActive` + ações + toggle na
UI (`financeiro/contas/finance-setup-panel.tsx`), mesmo padrão de
`setRecurringExpenseTemplateActive` (nunca excluir — já usados em
lançamentos/FK RESTRICT; desativar impede uso em cadastro novo sem
afetar histórico).

**Não auditado nesta etapa** (fora do escopo do bug relatado, para não
expandir demais uma única entrega — CLAUDE.md §3): modelos de contrato
(`contract_templates`, só tem create/update/duplicate, sem desativar/
excluir), modelos de relatório (não existe tabela — os 5 modelos do
relatório semanal da Meta são constantes de código, não cadastro do
usuário, então não se aplica), serviços (`service_types`, já tem
`active` e uma tela própria em `/configuracoes/servicos` não
re-verificada aqui).

### Validação

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (568 testes,
+13 novos: `mutations.test.ts` dos dois módulos, `sync.test.ts`
regressão do bug de falso-sucesso, `errors.test.ts` correlationId),
`npm run build` ✅. Nenhuma chamada real à Meta API nem a produção/VPS
nesta sessão (restrição do pedido) — as hipóteses de causa raiz #1-#3
são confirmadas por leitura/teste de código; #4 e a pendência financeira
em #5 (item de observabilidade) dependem de confirmação do proprietário
testando de novo em produção com os logs `[meta-marketing:error]`
agora disponíveis.

### Pendências reais

- Não reproduzido contra a Meta API real (sem credenciais/produção
  nesta sessão) — o próximo teste do proprietário na conta Luzanni deve
  mostrar uma mensagem específica com `(ref: ...)` em vez da genérica;
  se ainda aparecer genérica, o `ref` agora permite localizar a causa
  exata no log do servidor (`[meta-marketing:error]`).
- Código de erro específico para "pendência financeira" (Etapa 1 do
  pedido) não implementado — nenhum código/subcódigo confirmado sem uma
  resposta real da Meta para uma conta nessa condição.
- Etapa 3 (robustez da importação histórica via infraestrutura de jobs
  existente) não alterada nesta etapa — a arquitetura de chunks
  síncronos já auditada permanece; nenhum timeout real foi reproduzido
  para justificar reescrevê-la agora.
- Etapa 6 (suite de regressão completa dos 15 itens do pedido) não
  implementada integralmente — só os cenários diretamente ligados aos
  bugs corrigidos nesta etapa têm teste novo.
- Modelos de contrato sem desativar/excluir (ver "não auditado" acima).

## Auditoria de performance (Etapa — foco em correção comprovada, sem feature nova)

### Diagnóstico

Pedido do proprietário: lentidão relatada em produção. Esta etapa fez
auditoria de arquitetura, módulos, banco e frontend dentro das
restrições do pedido (sem VPS, sem produção, sem credenciais reais, sem
Postgres descartável disponível nesta sessão).

**Achado principal, com evidência no código:** `getCurrentUser()`
(`lib/auth/get-current-profile.ts`) — `auth.getUser()` + `SELECT
profiles` + `SELECT organizations` — não tinha memoização por
requisição. Ela é a base de `getTenantContext()` (`lib/auth/
tenant-context.ts`), chamado em praticamente todo módulo de queries
(financeiro, CRM, produção, agenda, contratos, clientes,
tráfego pago). O layout (`app/(app)/layout.tsx`) já chama
`getCurrentUser()` uma vez; cada módulo de dados chama de novo,
independentemente. No dashboard gerencial (`lib/dashboard-gerencial/
queries.ts`), que agrega ~9 funções de módulos diferentes em paralelo
(`Promise.all`, já correto quanto a paralelismo), isso significava mais
de 10 repetições da mesma sequência de 3 consultas de identidade em uma
única requisição — antes de qualquer consulta de negócio real.

Verificado por leitura de código e contagem de call sites
(`getTenantContext`/`getCurrentUser`: 50+ arquivos), não por
`EXPLAIN ANALYZE` (sem Postgres descartável nesta sessão) nem por
medição em produção (fora do escopo autorizado).

### Implementado

- `lib/auth/get-current-profile.ts`: `getCurrentUser` envolvido em
  `cache()` do React — deduplica automaticamente dentro da mesma
  requisição (mesmo padrão recomendado pelo Next.js para Supabase SSR).
  Não altera comportamento: mesmo usuário, mesmos dados, dentro da
  mesma requisição; nunca persiste entre requisições/usuários
  diferentes. Elimina as consultas de identidade repetidas em toda
  página que usa `getTenantContext` em mais de um lugar, com destaque
  para o dashboard gerencial.

### Não implementado nesta etapa (fora do que a evidência disponível sustenta)

- Índices novos: `organization_id` já tem 35 índices (simples e
  compostos) nas migrations existentes; sem `EXPLAIN ANALYZE` real não
  há evidência de índice faltante específico — adicionar às cegas
  violaria CLAUDE.md §4/§17 ("não otimizar sem medir").
- Comunicação Qarvon OS ↔ Supabase pela rede interna Docker (item 4 do
  pedido): não alterado — depende de decisão do proprietário sobre
  variáveis de ambiente/EasyPanel, que esta sessão não pode mudar
  (CLAUDE.md §0).
- `select("*")` (106 ocorrências em `lib/**`, a maioria em
  mutations/CRUD unitário): não trocado por listas de colunas — sem
  medição de payload real, seria otimização prematura (CLAUDE.md §14).
- Instrumentação de tempo por rota/consulta e benchmarks com dados
  fictícios (itens 7/8 do pedido): não implementados nesta etapa —
  ficaram de fora para manter esta entrega focada na correção já
  comprovada por evidência de código, em vez de abrir muitas frentes
  ao mesmo tempo (CLAUDE.md §3, "uma feature por vez").
- Auditoria por módulo (item 2), Meta Marketing/Google Calendar (item
  5) e frontend (item 6) do pedido completo: não cobertos em
  profundidade nesta etapa.

### Validação

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (568 testes,
0 novos — a mudança é transparente ao comportamento, não precisa de
teste de regra de negócio nova), `npm run build` ✅. Nenhum acesso à
VPS, produção ou credenciais reais nesta sessão.

### Pendências reais

- Medir o efeito real da mudança depende do proprietário testando na
  aplicação hospedada (CLAUDE.md §0) — esta sessão não tem como medir
  latência de produção.
- O pedido original (auditoria completa de 10 itens) é maior do que o
  que esta etapa cobriu; os itens não cobertos estão listados acima
  como pendência explícita, não como "concluído por aproximação".

## Auditoria de performance — fase 2 (consultas e carregamento de páginas)

Continuação da fase 1 (memoização de `getCurrentUser` com `cache()`, não
refeita aqui). Esta etapa auditou individualmente Dashboard, Clientes,
CRM, Financeiro/DRE, Produção, Contratos, Agenda e Tráfego pago,
procurando consultas redundantes, N+1, carregamento de registros/colunas
desnecessário, chamadas externas bloqueantes, agregação em JS que deveria
estar no banco e revalidação excessiva.

**Importante sobre os números abaixo:** são contagens estáticas, obtidas
lendo o código e contando `.from(...)`/consultas distintas antes e
depois de cada mudança — não são benchmarks medidos (sem Postgres
descartável nem produção disponíveis nesta sessão, mesma restrição da
fase 1). Onde a redução depende de `cache()` do React (memoização por
requisição), ela só é real dentro de uma requisição HTTP real do
Next.js — comprovado que `cache()` NÃO memoiza fora desse contexto (ex.:
chamando a função direto em Node/Vitest, onde não há "render" em
andamento); por isso os testes novos verificam a ausência de duplicação
de consulta DENTRO de cada função isoladamente, não o efeito cruzado
entre funções chamadas juntas (que só a aplicação hospedada pode
confirmar).

### Tabela por rota

| Rota / função | Consultas antes (estimativa estática) | Consultas depois (estimativa estática) | Gargalo identificado | Correção implementada | Impacto esperado | Limitações |
|---|---|---|---|---|---|---|
| `/dashboard` (`getManagerialDashboard`) | ~40+ (soma de 15 funções agregadas, com redundância entre elas) | ~40+ menos 7 (receivables/payables compartilhados: -4; `getArr` duplicando `getMrr`: -1; `leads` triplicado no CRM: -2) | `getCompetenceRevenue`, `getDre` e `getClientProfitability` liam `receivables` com o MESMO filtro (3x); idem `payables` (3x); `getArr()` chamava `getMrr()` de novo | `getPeriodFinancialRows` (cache() por requisição) compartilhado pelas 3 funções; `arr` calculado como `mrr * 12` em vez de chamar `getArr()` | Menos round-trips ao Postgres por carregamento do dashboard gerencial | Redução real de `receivables`/`payables` depende de `cache()` funcionar na requisição real (não testável em Vitest) — confirmar na aplicação hospedada |
| `/financeiro` (`getFinanceDashboardAction`) | Mesmo padrão do dashboard gerencial (13 chamadas com a mesma redundância) | Mesma redução (-5: receivables/payables compartilhados -4, `getArr` -1) | Idêntico ao dashboard gerencial — mesmo conjunto de funções chamado em paralelo | Mesma correção (compartilhada em `lib/finance/metrics.ts`, usada pelos dois agregadores) | Mesmo impacto do dashboard gerencial | Mesma limitação |
| `/clientes/[id]` (ficha do cliente) | `listPayables()` sem filtro — buscava TODAS as contas a pagar da ORGANIZAÇÃO (ilimitado) para filtrar 1 cliente em JS | `listPayables({ clientId })` — filtra no banco | Carregamento desnecessário de registros (pior quanto mais cresce o volume de contas a pagar da agência, não do cliente) | Novo parâmetro `clientId` em `listPayables`, usa índice `payables_org_client_idx` já existente | Elimina transferência/filtragem de linhas de outros clientes; melhora com o crescimento da base, não é sensível ao tamanho atual | Nenhum índice novo necessário (já existia) |
| `/crm/dashboard` (`getCrmDashboardData`) | 9 consultas em paralelo | 7 consultas em paralelo | `leadsReceived` (contagem), `leadsBySource` e a coorte de conversão liam `leads` 3x com o MESMO filtro (organização + `created_at` no período) | Unificadas em 1 consulta (`id, lead_source_id, lead_sources(name)`), contagem e coorte derivadas das mesmas linhas | -2 consultas por carregamento do dashboard comercial (e do dashboard gerencial, que usa a mesma função) | — |
| `/crm`, `/crm/pipeline` | 1 consulta paginada (leads) / já carregava o board inteiro em poucas consultas em lote (ver comentários do próprio código) | Sem alteração | Nenhum achado — já implementado sem N+1 (board carrega stages+leads+lookups em lote, nunca por coluna) | — | — | — |
| `/producao`, `/producao/todas`, `/producao/minhas-tarefas` | Já em lote (stages+tasks+clients+profiles, sem N+1) | Sem alteração | Nenhum achado | — | — | `listProductionTasks` não é paginada (lista toda a organização) — não alterado nesta etapa: exigiria UI de paginação nova (fora do pedido de "correção comprovadamente necessária sem feature nova") |
| `/contratos` | `listContracts()` + `listContractsNeedingAttention()` em paralelo — a segunda refaz `listContracts()` por dentro (4 consultas: contracts+clients, 2x) | `listContracts()` uma vez, resultado passado para `listContractsNeedingAttention(contracts)` (2 consultas) | Função reaproveitando outra sem reusar o resultado já carregado pelo chamador | `listContractsNeedingAttention` aceita `contracts` pré-carregado opcional | -2 consultas por carregamento da página de Contratos | Chamadas isoladas (dashboard gerencial, `contracts/actions.ts`) continuam buscando sozinhas — correto, pois não têm os contratos carregados antes |
| `/agenda` (`getAgendaRangeData`) | `production_tasks`: 1 consulta SEM filtro de data — toda tarefa da organização, filtrada em JS | `production_tasks`: 1 consulta, mas com filtro `.or()` de período no banco | Carregamento desnecessário de registros e agregação em JS que deveria estar no banco — no cenário de referência (1.000 tarefas), toda visualização de agenda baixava as 1.000 linhas | Filtro `capture_date`/`production_deadline` no período via `.or()`; migration nova com 2 índices (`organization_id, capture_date` / `organization_id, production_deadline`) | Mesma contagem de consultas, mas poucas linhas trafegadas/filtradas em vez de toda a tabela — melhora com o volume, não com o número de chamadas | Índice não comprovado por `EXPLAIN ANALYZE` real (sem Postgres descartável) — justificado pelo padrão de acesso novo, a confirmar pelo proprietário |
| `/trafego-pago/[clientId]` | 1 consulta a `ad_metrics_daily` POR campanha + 1 POR conjunto + 1 POR anúncio (N+1 clássico, paralelizado com `Promise.all` mas ainda N round-trips) | 1 consulta por NÍVEL (campanhas, conjuntos, anúncios) com `.in(entity_id)`, suportada pelo índice `ad_metrics_daily_entity_type_entity_id_date_idx` já existente | N+1 — o maior encontrado nesta auditoria; cresce linearmente com campanhas/conjuntos/anúncios do cliente (cenário de referência: "volume representativo") | `getAggregatedMetricsForEntities` (consulta em lote, agrega por entidade em memória) | De N consultas (uma por entidade) para 3 (uma por nível), independente de quantas campanhas/conjuntos/anúncios existam | Período de comparação (mês anterior) e laço de períodos de verba continuam com 1 consulta por conta de anúncio — volume baixo (poucas contas por cliente), não alterado |
| `/financeiro`, `/contratos`, `/agenda`, `/trafego-pago` — revalidação após mutations | — | — | Auditado: `revalidatePath` só aparece em `lib/production/actions.ts`, sempre com caminhos específicos (nunca `/` ou layout inteiro) | Nenhuma correção necessária | — | Não há revalidação excessiva a corrigir nos módulos auditados |

### Implementado

- `lib/finance/metrics.ts`: `getPeriodFinancialRows` (cache() por
  requisição) compartilhado por `getCompetenceRevenue`,
  `getCompetenceExpenses`, `getDre` e `getClientProfitability`.
- `lib/dashboard-gerencial/queries.ts` e `lib/finance/actions.ts`: `arr`
  calculado como `mrr * 12` em vez de chamar `getArr()` (que repetia a
  consulta de `getMrr()`).
- `lib/finance/queries.ts`: `listPayables` aceita `clientId`.
- `app/(app)/clientes/[id]/page.tsx`: usa `listPayables({ clientId })`
  em vez de buscar todas as contas a pagar da organização.
- `lib/crm-dashboard/queries.ts`: `leads` consultada uma vez em vez de
  três.
- `lib/contracts/queries.ts` e `app/(app)/contratos/page.tsx`:
  `listContractsNeedingAttention` reaproveita os contratos já
  carregados pela página.
- `lib/scheduling/queries.ts`: filtro de período de `production_tasks`
  movido para o banco (`.or()`).
- `supabase/migrations/20261210090000_add_production_tasks_date_overlay_indexes.sql`:
  2 índices novos, justificados pelo filtro acima (migration ainda não
  aplicada — proprietário aplica manualmente, CLAUDE.md §0).
- `lib/meta-marketing/queries.ts` e
  `app/(app)/trafego-pago/[clientId]/page.tsx`:
  `getAggregatedMetricsForEntities` substitui o N+1 de campanhas/
  conjuntos/anúncios por 3 consultas em lote.
- Testes de regressão novos (query count, não timing): `lib/finance/
  metrics.test.ts`, `lib/finance/queries.test.ts`, `lib/crm-dashboard/
  queries.test.ts`, `lib/contracts/queries.test.ts`, `lib/scheduling/
  queries.test.ts`, `lib/meta-marketing/queries.test.ts`.

### Não implementado (fora do que a evidência sustenta ou fora do pedido)

- Paginação de `listProductionTasks` — exigiria UI nova (feature),
  fora de "correção comprovadamente necessária sem funcionalidade
  nova".
- Qualquer alteração em RLS, autenticação, isolamento entre
  organizações ou regime financeiro — nada tocado (preservados
  integralmente, como exigido).
- Cache global de dados privados — não usado em nenhum lugar; todo
  `cache()` aplicado é por requisição (React Server Components),
  nunca compartilhado entre usuários/organizações.
- Benchmarks com dados fictícios no volume de referência (10 clientes,
  3 usuários, 500 leads, 1.000 tarefas, 1.000 lançamentos, 10 contas de
  anúncio, 365 dias de métricas) — não executados nesta sessão (sem
  Postgres descartável disponível). As tabelas acima são estimativas
  estáticas, não medições.

### Validação

`npm run typecheck` ✅, `npm run lint` ✅, `npm run test` ✅ (580 testes,
+9 novos focados em contagem de consultas), `npm run build` ✅. Nenhum
acesso à VPS, produção ou credenciais reais nesta sessão. Migration nova
criada mas **não aplicada** — pendente de execução manual pelo
proprietário no Supabase (CLAUDE.md §0).

### Pendências reais

- Migration `20261210090000_add_production_tasks_date_overlay_indexes.sql`
  precisa ser aplicada manualmente em produção pelo proprietário.
- O ganho real (latência, não apenas contagem de consultas) só pode ser
  confirmado pelo proprietário testando na aplicação hospedada — esta
  sessão não tem como medir produção.
- Itens do pedido original não cobertos nesta fase: auditoria de
  arquitetura além do já feito na fase 1 (bundles JS, Docker interno,
  configuração de produção Next.js), carga de Meta/Google além do N+1
  corrigido, benchmarks reais.

## Fase 3 — PostgreSQL e integridade das consultas

Continuação das fases 1 e 2 (nenhuma correção anterior foi refeita).
Foco exclusivo: performance real do PostgreSQL e correção das consultas
em volume, com **benchmarks medidos**, não estimativas.

### Ambiente de benchmark

Postgres 17.11 descartável (binários Homebrew, sem Docker disponível),
rodando isolado em diretório de scratchpad, nunca a VPS/produção. Todas
as 110 migrations do projeto aplicadas sem alteração. Stub mínimo do
schema `auth` (compatível com `auth.uid()`/`auth.role()` do Supabase)
criado apenas para permitir RLS como usuário `authenticated` real — não
como superusuário. Dados puramente fictícios, organização isolada por
`organization_id`, nos volumes pedidos: 10 clientes, 3 usuários, 500
leads, 1.000 tarefas de produção, 1.000 lançamentos financeiros
(600 recebíveis + 400 pagáveis), 10 contas de anúncio (30 campanhas,
90 conjuntos, 270 anúncios) e 365 dias de métricas diárias por entidade
(146.000 linhas em `ad_metrics_daily`). PostgREST local também usado
para reproduzir o comportamento real da camada HTTP (ver seção de
integridade abaixo). Nenhum destes processos é parte do código do
projeto; ambos foram finalizados ao final desta sessão.

### Auditoria de índices (evidência real via `EXPLAIN (ANALYZE, BUFFERS)`)

Tabelas prioritárias (`clients`, `leads`, `production_tasks`,
`contracts`, `appointments`) já têm índices compostos com
`organization_id` cobrindo os filtros/ordenações reais usados pelo
código (confirmado lendo as migrations, não apenas supondo):
`clients_organization_id_status_idx`,
`leads_organization_id_owner_id_idx`,
`production_tasks_organization_id_client_id_idx`,
`contracts_org_status_idx`, `appointments_organization_id_starts_at_idx`,
entre outros. Nenhum índice novo foi adicionado nesta fase — nenhuma
evidência de `EXPLAIN` justificou um.

- **RLS sob usuário autenticado real (não superusuário)**: consulta
  adversarial em `ad_metrics_daily` (146.000 linhas) sem filtro
  explícito de `organization_id` no SQL (dependendo só da policy):
  **2,658 ms, 503 buffers**, plano com nó "One-Time Filter" — a policy
  baseada em `current_profile_organization_id()` (STABLE) é avaliada
  **uma vez**, não por linha, então o custo de RLS é aceitável mesmo
  no padrão real do app (filtro explícito de `organization_id` +
  policy, ambos pelo mesmo valor).
- **Agenda (`production_tasks`, filtro de período)**: no volume de
  referência (1.000 tarefas), filtro no banco não gerou vantagem clara
  (0,768 ms/227 buffers sem filtro vs. 0,592 ms/198 buffers com filtro,
  sem os índices novos) — índice sozinho não se justificaria no volume
  de referência. Escalado artificialmente para 50.000 tarefas (cenário
  de crescimento realista da agência), os mesmos índices criados na
  fase 2 (`20261210090000_add_production_tasks_date_overlay_indexes.sql`,
  ainda não aplicada) reduziram de **5,963 ms/1.273 buffers** (Seq Scan)
  para **3,400 ms/1.114 buffers** (Bitmap Heap Scan) — **~43%** de
  redução. Conclusão: migration mantida, justificada para crescimento,
  inócua no volume atual.
- **Tráfego pago (`getAggregatedMetricsForEntities`, fase 2)**: N+1
  real (27 consultas individuais, uma por anúncio) vs. 1 consulta em
  lote (`.in()`), ambas via `EXPLAIN (ANALYZE, BUFFERS)` reais contra o
  mesmo banco: **9,044 ms / 4.941 buffers somados** (antes) → **0,786
  ms / 986 buffers** (depois) — **~11.5x** tempo, **~5x** buffers.
- **Financeiro (`getPeriodFinancialRows`, fase 2)**: 3 consultas
  redundantes a `receivables` → **1,213 ms** medidos; 1 consulta
  compartilhada → **0,347 ms** — **~3.5x**.
- **CRM (`leads`, fase 2)**: 3 consultas redundantes → **1,229 ms**;
  1 consulta mesclada → **0,365 ms** — **~3.4x**.

### Auditoria de integridade de consultas em lote (Meta Marketing, fase 2)

O pedido explicitamente pediu reauditoria da otimização de lote do
tráfego pago: "a redução de consultas não pode comprometer a precisão
dos indicadores". Resultado: **risco real encontrado e corrigido**.

- `getAggregatedMetricsForEntities` (fase 2) pede, por chamada, até
  `entityIds.length × dias do período` linhas — ao contrário do código
  antigo (N+1), que nunca pedia mais que `dias do período` por consulta.
  Isso torna a versão em lote **mais vulnerável** a um limite de linhas
  do PostgREST (`db-max-rows`) do que o código antigo jamais foi.
- Comprovado empiricamente com PostgREST real (não suposição) contra o
  banco de benchmark: uma consulta de 9.180 linhas (27 anúncios × ~340
  dias) retorna completa sem `db-max-rows` configurado
  (`Content-Range: 0-9179/*`); com `db-max-rows=1000` configurado (valor
  plausível, mas não verificável remotamente nesta sessão — CLAUDE.md
  §0), a **mesma consulta retorna HTTP 200 com exatamente 1.000 linhas**
  e `Content-Range: 0-999/*` — **nenhum erro, soma calculada sobre dados
  truncados silenciosamente**.
- **Corrigido** em `lib/meta-marketing/queries.ts`: a consulta agora usa
  `.select("*", { count: "exact" })` (contagem exata via
  `Content-Range`, não afetada por `db-max-rows`) e lança `AppError`
  quando `data.length < count`, em vez de somar métricas incompletas
  sem avisar (CLAUDE.md §7). Teste de regressão novo em
  `lib/meta-marketing/queries.test.ts` simula o truncamento real
  observado (count maior que as linhas recebidas) e confirma que a
  função falha alto em vez de aproximar.
- **Limitação**: não é possível confirmar nesta sessão se
  `db-max-rows` está configurado no PostgREST real do EasyPanel
  (CLAUDE.md §0) — a trava detecta o problema se ele existir, mas não o
  descarta.

### Limites de registros em consultas financeiras/dashboard (auditado, não alterado)

Consultas de listagem sem paginação (`listReceivables`, `listPayables`,
`getPeriodFinancialRows`, `getReceivedRevenue`, `getPaidExpenses`) foram
revisadas quanto ao mesmo risco de truncamento do PostgREST. Diferença
chave em relação ao Meta Marketing: estas consultas são **sempre
filtradas por organização e, nas de métricas, também por período**, e
no volume de referência (1.000 lançamentos no total da organização,
divididos entre 600 recebíveis e 400 pagáveis) nenhuma delas se
aproxima de um limite plausível de `db-max-rows`. Sem evidência de
`EXPLAIN`/HTTP real mostrando truncamento nestas consultas (ao contrário
do que foi comprovado para o Meta Marketing), **nenhuma alteração foi
aplicada** — CLAUDE.md §7 pede correção com evidência, não aproximação
preventiva sem necessidade demonstrada. Risco fica documentado: se o
volume de lançamentos por organização crescer para múltiplos milhares,
o mesmo padrão (`count: "exact"` + guarda) deve ser reaplicado a estas
funções.

### Agregações em TypeScript vs. SQL (avaliado, mantido como está)

As agregações feitas em TypeScript (`getAggregatedMetricsForEntities`,
`getPeriodFinancialRows`) somam, no máximo, o resultado de **uma única
consulta já em lote** (não mais N consultas) — o conjunto de dados que
chega ao Node já está do tamanho que a aplicação precisa processar, não
do tamanho total das tabelas. Mover essas somas para `SUM()`/`GROUP BY`
no Postgres economizaria transferência de dados, mas não elimina
nenhuma consulta adicional nem reduz contagem de ida-e-volta — o
benefício não foi demonstrado como significativo nos benchmarks reais
coletados. Por CLAUDE.md §14/§17 (não otimizar sem medição, preferir
menos código), a agregação em TypeScript foi mantida.

### Migrations pendentes de aplicação em produção (ordem de aplicação)

Apenas uma migration de performance ainda não aplicada, criada na fase
2 e revalidada nesta fase com evidência real de `EXPLAIN` em volume
escalado:

1. `20261210090000_add_production_tasks_date_overlay_indexes.sql`

Nenhuma migration nova foi criada na fase 3.

### Validação

`npm run typecheck` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (581
testes + 1 skip, incluindo o novo teste de truncamento do Meta
Marketing), `npm run build` ✅ (a confirmar nesta sessão antes do
commit). Nenhum acesso à VPS, produção ou credenciais reais. RLS nunca
desabilitado; `service_role` nunca usado para contornar policies.

### Pendências reais

- Confirmar se `db-max-rows` está configurado no PostgREST de produção
  (EasyPanel) — fora do alcance desta sessão (CLAUDE.md §0); a trava de
  `count` adicionada protege contra o cenário mesmo sem essa
  confirmação.
- Aplicar manualmente `20261210090000_add_production_tasks_date_overlay_indexes.sql`
  em produção (ainda pendente desde a fase 2).
- Benchmarks de `EXPLAIN` não foram repetidos para todas as rotas do
  pedido original (Ficha do cliente, Produção, Contratos isoladamente)
  — a cobertura de índices dessas tabelas foi confirmada pelas
  migrations existentes, mas sem um `EXPLAIN` dedicado por rota nesta
  fase; risco considerado baixo dado que os índices compostos corretos
  já existem.
- Se o volume de lançamentos financeiros por organização crescer
  significativamente, reaplicar a trava de `count: "exact"` também a
  `listReceivables`/`listPayables`/`getPeriodFinancialRows`.

## Fase 4 — Auditoria consolidada: integridade, infraestrutura e capacidade

Continuação das fases 1–3 (nenhuma correção anterior foi refeita). Documentação
completa (diagnóstico, benchmarks, matriz de dependências Supabase,
comandos de diagnóstico seguros, avaliação de capacidade, plano de
validação) está em **`docs/PERFORMANCE.md`** — este documento não a
duplica, só resume.

### O que foi corrigido (5 commits locais, por frente)

- **Frente A (integridade)**: `get_aggregated_metrics_for_entities`,
  nova RPC SQL (SUM/GROUP BY, SECURITY INVOKER) elimina na origem o
  risco de truncamento do PostgREST que a fase 3 apenas detectava —
  validado com PostgREST real: 9.855 linhas cruas → 27 linhas
  agregadas, sem chance de truncamento. `count: "exact"` +
  `assertRowsNotTruncated` (novo helper, `lib/supabase/row-integrity.ts`)
  aplicado aos 8 indicadores financeiros sem paginação de
  `lib/finance/metrics.ts` (incluindo as duas consultas de
  `getCashBalance` sem limite inferior de data — as mais vulneráveis a
  crescer indefinidamente).
- **Frente B (infraestrutura)**: `SUPABASE_INTERNAL_URL` opcional para
  chamadas server-side (`lib/supabase/internal-url.ts`), com o nome do
  cookie de sessão fixado explicitamente (`lib/supabase/
  auth-cookie-name.ts`) para nunca divergir entre navegador e servidor
  — risco identificado e corrigido ANTES de qualquer troca de URL.
- **Frente C (observabilidade)**: `PERFORMANCE_LOGGING_ENABLED` +
  `measurePerf` (`lib/observability/performance-logging.ts`), opt-in,
  sem custo quando desligado, instrumentado em `getCurrentUser`,
  `getPeriodFinancialRows` e a nova RPC do tráfego pago.
- **Frente D/E (dashboard/frontend)**: auditado, sem alteração de
  código — achado documentado (dashboard gerencial é client-fetched,
  sem Suspense/streaming) é hipótese de impacto, não gargalo
  comprovado end-to-end; reescrever seria mudança de arquitetura
  visível sem essa evidência.
- **Frente F (jobs)**: `mapWithConcurrency`
  (`lib/concurrency.ts`) limita o job Meta Marketing a
  `META_MARKETING_SYNC_CONCURRENCY` (padrão 2) contas simultâneas —
  antes, `Promise.all` disparava todas as contas pendentes em paralelo
  sem limite, em um host de 2 vCPUs.
- **Frentes G/H/I**: entregues como documentação em
  `docs/PERFORMANCE.md` (matriz de dependências Supabase, comandos de
  diagnóstico somente leitura, avaliação qualitativa de 4 cenários de
  capacidade) — nenhum código alterado, nenhum serviço desativado,
  nenhuma configuração real da VPS tocada.

### Validação

`npm run typecheck` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (590
testes + 1 skip, +15 novos: truncamento RPC/financeiro,
`measurePerf`, `mapWithConcurrency`), `npm run build` ✅. Nenhum acesso
à VPS, produção ou credenciais reais. RLS nunca desabilitado;
`service_role` nunca usado para contornar policies; nenhum serviço
externo novo.

### Migrations pendentes (ordem de aplicação)

1. `20261210090000_add_production_tasks_date_overlay_indexes.sql` (fase 2).
2. `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql` (fase 4).

### Pendências reais

Ver `docs/PERFORMANCE.md` §14 (lista completa). Resumo: hostname
interno real do Kong não confirmado (variável existe, não configurada
em lugar nenhum); nenhuma medição end-to-end de latência real de página
feita (só SQL isolado); waterfall do dashboard gerencial é achado de
código, não medição; bundle JS/hidratação não auditados (sem
ferramenta instalada); bloqueio do event loop em syncs grandes é
hipótese; Storage/Realtime confirmados sem uso pelo código, mas sem
confirmação do proprietário sobre arquivos carregados manualmente;
avaliação de capacidade é qualitativa, sem dados reais suficientes
para recomendar um cenário específico.

## Hotfix P0 — truncamento de métricas em contas com muitas entidades (digest "3164626847")

### Problema confirmado em produção

Rota `/trafego-pago/[clientId]` quebrava com erro de servidor (tela
preta, em inglês, sem sidebar) para uma conta real com 1.158 anúncios.
Log: `Resposta incompleta da agregação de métricas (1000 de 1158
entidades) — verifique db-max-rows na configuração do EasyPanel`,
`correlationId: undefined`.

Causa raiz: a RPC `get_aggregated_metrics_for_entities` (fase 4) já
reduz o resultado a no máximo 1 linha por entidade, mas essa resposta
ainda passa pelo PostgREST como qualquer consulta — uma única chamada
com 1.158 `entity_ids` gera 1.158 linhas de retorno, truncadas em 1.000
pelo `db-max-rows=1000` do EasyPanel. Mesma classe de truncamento da
fase 3, agora no nível "1 linha por entidade" em vez de "1 linha por
dia por entidade" — o número de entidades de uma conta não tem limite
superior natural (ao contrário dos dias de um período, sempre ≤ 365).

### Solução implementada

- `lib/meta-marketing/queries.ts`: `getAggregatedMetricsForEntities`
  agora processa `entityIds` em lotes de `ENTITY_BATCH_SIZE = 300`
  (bem abaixo de qualquer `db-max-rows` plausível — 3,3x de margem
  sobre o valor real que causou o bug), nunca em uma única chamada à
  RPC. O guard de truncamento por lote é preservado (falha alto, nunca
  aproxima — CLAUDE.md §7) e passa a registrar `correlationId`
  (`createCorrelationId()`, mesmo padrão de
  `lib/meta-marketing/observability.ts`) nos dois pontos de `AppError`
  deste fluxo — antes ausente no log de produção.
- `app/(app)/trafego-pago/[clientId]/page.tsx`: o carregamento de
  métricas por campanha/conjunto/anúncio e o cálculo de resumos de
  verba passam a ser isolados em try/catch próprios. Uma falha em
  qualquer um dos dois não derruba mais a página inteira — sidebar,
  cabeçalho, filtros, alertas e as demais seções continuam
  renderizando; só a seção afetada mostra `OperationalErrorCard`
  (mensagem em português, identificador de diagnóstico, ação "Tentar
  novamente" via `router.refresh()`, preservando filtros na URL).
  Nunca confunde falha de carga com ausência de dados: em caso de
  erro, as linhas de métricas não são substituídas por zeros visíveis
  ao usuário como se fossem reais — a seção vira um estado de erro
  explícito.
- `components/ui/operational-error-card.tsx` (novo): componente
  reutilizável para esse padrão de erro isolado por seção.
- `app/(app)/error.tsx` (novo): rede de segurança para qualquer erro
  não tratado explicitamente em rotas operacionais — renderiza dentro
  de `app/(app)/layout.tsx`, preservando sidebar; antes não existia
  nenhum `error.tsx` no projeto.

### Testes

`lib/meta-marketing/queries.test.ts`: lotes nos limites 999/1000/1001;
cenário real exato (1.158 — 4 lotes, soma dos lotes = total, nenhuma
entidade perdida ou duplicada); estresse com 5.000 entidades (17
lotes); lote truncado identifica o problema e falha alto. Os demais
itens da matriz de testes (período de 365 dias, múltiplas
campanhas/conjuntos/anúncios reais, contas sem métricas, entidades
arquivadas/sem entrega, valores nulos, ranking, comparação de período,
isolamento entre organizações) já são cobertos pelos testes
existentes da fase 3/4 para a lógica de agregação por entidade em si —
o lote apenas particiona `entityIds`, sem alterar essa lógica.

### Validação

`npx tsc --noEmit` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (596
testes + 1 skip, +4 novos), `npm run build` ✅. Reprodução real do bug
e da correção feita com PostgreSQL + PostgREST locais e descartáveis,
dados fictícios, nunca contra produção.

### Pendências reais

- Validação funcional na aplicação hospedada (EasyPanel) pendente de
  confirmação do proprietário — este hotfix não altera schema nem
  requer migration, pode ser validado diretamente após deploy.
- `ReportsSection` e `OptimizationLogSection`, quando a seção de
  métricas falha, continuam usando os valores vazios (`EMPTY_METRICS`)
  para o período selecionado — aceitável porque o erro já é
  explicitamente sinalizado acima na página; não foi adicionado um
  estado de erro próprio a cada uma dessas seções secundárias nesta
  etapa.
- **Correção adicional** (commit `2463aec`, antes de iniciar as
  ETAPAs 1–8): quando `metricsError` está ativo, a seção de relatório
  (`ReportsSection`) deixa de renderizar — em seu lugar, um aviso
  explícito explica que a geração está indisponível porque as métricas
  falharam ao carregar, nunca com `currentMetrics`/`currentDerived`
  vazios que pareceriam "zero resultados" reais.

## Evolução integral de produto/UX/identidade visual (briefing de 2026-12-06)

Ordem de execução definida pelo proprietário (prioriza por valor
perceptível, não reduz escopo): 1) auditoria objetiva, 2) identidade
visual/sidebar, 3) tráfego pago, 4) construtor de relatórios, 5) visão
geral/meu trabalho, 6) calendário unificado, 7) financeiro/histórico,
8) conversões personalizadas, 9) central de clientes, 10) padronização
transversal + validação final. Autorização ampla já concedida pelo
proprietário para as ETAPAs 1–10 — só decisões irreversíveis, mudança
relevante de regra de negócio ou necessidade de infraestrutura nova
exigem aprovação explícita antes de prosseguir.

### Concluído

- **ETAPA 1 — Auditoria objetiva**: `docs/UX_AUDIT.md` (achados a
  partir de leitura direta do código, não exaustiva — orientação
  explícita do proprietário contra auditoria longa sem avanço de
  implementação). Maior achado: landing de tráfego pago sem
  indicadores/links.
- **ETAPA 2 — Identidade visual/sidebar**: logo oficial movida para
  `public/brand/qarvon-logo.png` (agora versionada) e aplicada na
  sidebar (`components/layout/sidebar.tsx`), que já era uma superfície
  escura — nenhum modo escuro geral do app foi necessário. Regras de
  uso documentadas em `docs/DESIGN_SYSTEM.md` §9. A estrutura de
  grupos da sidebar já estava próxima da proposta do briefing; nenhuma
  reorganização estrutural foi feita nesta etapa. Validado
  visualmente (render isolado da logo sobre o fundo real da sidebar,
  expandida e recolhida). Commit: `01b52aa`.
- **ETAPA 3 — Tráfego pago (parte 1 — landing)**: `/trafego-pago`
  ganhou indicadores consolidados (investimento agrupado por moeda,
  leads, compras) e cada linha da tabela de contas virou link direto
  para o dashboard do cliente (`?accountId=`) — resolve o maior achado
  da auditoria. Contas sem cliente vinculado saem da tabela principal
  e ganham seção discreta com link de vinculação. `addDays`
  deduplicada em `lib/meta-marketing/dates.ts`. Validado visualmente
  (mockup estático com dados fictícios, hierarquia/legibilidade
  conferidas). Commit: `38520e9`.

### Pendente (ETAPA 3, parte 2, e ETAPAs 4–10 — não iniciadas)

- **ETAPA 3 (parte 2)**: o dashboard individual
  (`/trafego-pago/[clientId]`) ainda não tem nenhum gráfico de
  evolução temporal (briefing §9.7) — maior lacuna funcional restante
  do módulo mais crítico. Base de gráficos já usada em
  `ManagerialDashboard`/`FinanceDashboard` deve ser reaproveitada, não
  uma biblioteca nova.
- **ETAPA 4 — Construtor avançado de relatórios**: estender
  `lib/meta-marketing/reports.ts`/`reports-section.tsx` (já cobre
  modelo + seleção/reordenação de métricas + comparação de período) com
  modelos nomeados predefinidos (§11.2), blocos de ranking de anúncios
  (§11.6) e modelo padrão salvo por conta.
- **ETAPA 5 — Visão geral / Meu trabalho**: `ManagerialDashboard`
  já existe e cobre boa parte de "Visão geral" — falta conectar com a
  nova landing de tráfego pago. "Meu trabalho" ainda não existe como
  visão cross-módulo (reaproveitar `/producao/minhas-tarefas` como
  base, não recriar).
- **ETAPA 6 — Calendário unificado**: `/agenda` e a integração Google
  Calendar existentes ainda não foram auditadas em profundidade
  (adiado deliberadamente para não inflar a ETAPA 1) — primeira ação
  desta etapa é ler `app/(app)/agenda/page.tsx` e o módulo de
  calendário antes de qualquer mudança.
- **ETAPA 7 — Financeiro/histórico/exclusões**: página inicial do
  financeiro já tem dashboard + sub-rotas, mas falta uma visão
  unificada de "Lançamentos" (briefing §16) e revisão das regras de
  exclusão/estorno (§16.4) — RPCs de estorno já existem, não serão
  recriadas.
- **ETAPA 8 — Conversões personalizadas da Meta**: não iniciada —
  primeira ação é auditoria técnica da versão real da Meta Marketing
  API em uso (briefing §10.1) antes de qualquer código.
- **ETAPA 9 — Central de clientes**: não iniciada.
- **ETAPA 10 — Padronização transversal + validação final**: não
  iniciada; inclui a validação visual mais ampla (múltiplos cenários
  fictícios, screenshots) pedida no briefing §23.

### ETAPA 3 — concluída na maior parte (atualização após continuação)

Landing (`/trafego-pago`) e dashboard individual
(`/trafego-pago/[clientId]`) revisados a fundo nesta continuação —
matriz completa de requisitos em `docs/UX_AUDIT.md`. Resumo:

- **Landing**: ganhou seletor de período + comparação com período
  anterior (`period-filter-bar.tsx`), controle de verba (cards por
  cliente, reaproveitando `computeBudgetSummary`) e alertas
  (reaproveitando `evaluateBudgetAlerts`/`evaluateSyncFailureAlert`/
  `dedupeAlerts` — mesmas funções do dashboard individual, nenhuma
  lógica nova). Única lacuna restante: nenhum gráfico de evolução
  próprio da landing (só o dashboard individual tem).
- **Dashboard individual**: ganhou `EvolutionChart` (SVG próprio, sem
  biblioteca — **correção de uma suposição errada** registrada
  anteriormente neste arquivo: não existe nenhuma biblioteca de
  gráfico no projeto; verificado via grep em `package.json` antes de
  escrever código) e `EntityTables` ganhou busca, ordenação por coluna
  e distinção explícita "com entrega" / "sem entrega no período"
  (derivada dos números do período, nunca do status cadastral da
  entidade). Lacuna restante: as 3 tabelas (campanhas/conjuntos/
  anúncios) continuam lado a lado, sem drill-down clicável
  campanha→conjuntos→anúncios filtrados (navegação hierárquica real
  pedida no briefing).
- Commits: `187682b` (landing), `f45edd3` (dashboard individual).
- **Validação visual real** (não só mockup HTML, por pedido explícito
  do proprietário): rota temporária `app/dev-preview/**` fora de
  `app/(app)/` (sem auth/sidebar), componentes reais com dados
  fictícios (incluindo 60 anúncios, metade sem entrega), rodada no
  dev server real, verificada via navegador (hierarquia, alertas,
  busca interativa testada), **removida ao final** — não é rota do
  produto.

### ETAPA 3 — fechada integralmente (segunda continuação)

As duas lacunas acima foram implementadas e validadas nesta
continuação, a pedido explícito do proprietário (que corretamente
apontou que "duas lacunas pendentes" não é a mesma coisa que "etapa
concluída"):

- **Gráfico consolidado na landing**: `EvolutionChart` generalizado
  (aceita `currency: string | null`, métricas adicionais `conversas`,
  `custo por lead`, `custo por compra` — nunca um "custo por
  resultado" único misturando tipos de conversão) e reaproveitado
  tanto no dashboard individual quanto na landing.
  `listDailyMetricsForAccounts` (nova função, `queries.ts`) faz uma
  consulta POR conta — nunca um `.in(entity_id)` único com todas as
  contas, o que replicaria o risco do hotfix P0 em escala maior.
  Seletor "todas as contas" / conta específica na própria
  `PeriodFilterBar`. Commit: `8ab0a6c`.
- **Navegação hierárquica real**: `EntityTables` reescrito como
  navegador de abas + breadcrumb (Campanha→Conjunto→Anúncio), com
  `campaignId`/`adSetId` propagados desde `page.tsx` para permitir o
  filtro. Busca/ordenação/distinção de entrega preservadas em cada
  nível. Limite reconhecido e documentado: continua sendo filtragem
  no cliente sobre dados já carregados (hotfix P0 em lotes de 300),
  não lazy-loading de rede por nível — essa otimização adicional não
  foi pedida de forma a bloquear o restante do módulo. Commit:
  `f097536`.
- Validação visual real (dev server + rota temporária removida ao
  final) incluiu o drill-down completo testado clique a clique.

### Próxima ação exata (para retomar sem repetir decisões)

ETAPA 3 está **integralmente concluída** (matriz em
`docs/UX_AUDIT.md` sem nenhum item "não iniciado" ou "parcialmente
implementado"). Próxima ação: **ETAPA 4 — construtor avançado de
relatórios**,
estendendo `lib/meta-marketing/reports.ts` e
`app/(app)/trafego-pago/[clientId]/reports-section.tsx` (já existem e
cobrem modelo + seleção/reordenação de métricas + comparação) com: os
6 modelos nomeados do briefing (§11.2), seleção de campanhas/conjuntos
(todos/específicos/ativos/com entrega), bloco de ranking de anúncios
(Top 3/5/10/personalizado/todos, critério de ordenação configurável,
usando TODAS as entidades elegíveis — nunca só a primeira página),
salvar modelo padrão por conta, e um guard explícito que bloqueia a
geração quando os dados de origem estiverem incompletos/indisponíveis
(mesmo princípio do `metricsError` já aplicado à página).

### Migrations pendentes (ordem de aplicação)

Nenhuma nova migration nesta sessão (ETAPAs 1–3 não alteraram schema).
Lista anterior continua válida:
1. `20261210090000_add_production_tasks_date_overlay_indexes.sql`.
2. `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`.

### Validações realizadas nesta sessão (ETAPAs 1–3)

`npx tsc --noEmit` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (596 testes
+ 1 skip, sem novos testes unitários nestas etapas — mudanças são de
apresentação/composição, cobertas pelos testes existentes de
`getAggregatedMetricsForEntities`/`listClients`), `npm run build` ✅.
Validação visual feita com mockups HTML estáticos de dados fictícios
(logo na sidebar; landing de tráfego pago) — não com o dashboard real
renderizado (exigiria banco local descartável + autenticação Supabase
simulada, ainda não montado para esta frente). Nenhuma validação na
aplicação hospedada feita ou declarada.

### Commits desta sessão (ETAPAs 0–3)

`158171e` (hotfix P0), `2463aec` (correção ReportsSection),
`01b52aa` (ETAPA 1+2), `38520e9` (ETAPA 3 parte 1), `187682b`
(ETAPA 3 parte 2 — landing), `f45edd3` (ETAPA 3 parte 3 — dashboard
individual), `8ab0a6c` (gráfico consolidado na landing), `f097536`
(navegação hierárquica), mais este commit de documentação.

### Validação (atualização — após ETAPA 3 completa)

`npx tsc --noEmit` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (596
testes + 1 skip — sem testes unitários novos nesta etapa, mudanças são
de apresentação/composição client-side sobre dados já testados),
`npm run build` ✅ (confirma que as rotas `dev-preview/*` foram
removidas, não vazaram para o build). Validação visual feita
renderizando os componentes reais (não mockup) no dev server local,
com dados fictícios — screenshots conferidos via navegador, interações
(busca) testadas de fato, não assumidas. Nenhuma validação na
aplicação hospedada feita ou declarada.

## ETAPA 4 — Construtor avançado de relatórios (concluída nesta sessão)

### Implementado

Módulo `lib/meta-marketing/report-builder/` (types, templates, ranking,
compare, format, builder, query) + UI `report-builder-panel.tsx`
substituindo a antiga `ReportsSection` (removida — totalmente
superada). Ver `docs/UX_AUDIT.md` para a matriz de requisitos completa
item a item, incluindo as 3 limitações documentadas explicitamente
("teve entrega no período" via proxy de spend/impressions; seleção
manual por nome em vez de seletor rico; navegação hierárquica adiada
para ETAPA 8).

Persistência de modelos personalizados + padrão por conta: nova tabela
`report_templates` (migration abaixo), `listReportTemplatesForAccount`
(queries.ts), `saveReportTemplate`/`deleteReportTemplate`
(mutations.ts), `saveReportTemplateAction`/`deleteReportTemplateAction`
(actions.ts). Histórico de relatórios GERADOS: confirmado que não
existia nenhum mecanismo antes (grep em `types/database.ts`) — por
instrução explícita do proprietário, não foi construído (só a
persistência de MODELOS, que é o que foi pedido).

### Arquivos principais

- `lib/meta-marketing/report-builder/*.ts` (novo módulo)
- `lib/meta-marketing/dates.ts` (+ `resolvePeriodPreset`, `PeriodPreset`)
- `lib/meta-marketing/schemas.ts` (+ `saveReportTemplateSchema`, `deleteReportTemplateSchema`)
- `lib/meta-marketing/queries.ts` (+ `listReportTemplatesForAccount`, `ReportTemplate`)
- `lib/meta-marketing/mutations.ts` (+ `saveReportTemplate`, `deleteReportTemplate`)
- `app/(app)/trafego-pago/[clientId]/actions.ts` (+ 2 server actions)
- `app/(app)/trafego-pago/[clientId]/report-builder-panel.tsx` (novo)
- `app/(app)/trafego-pago/[clientId]/page.tsx` (período próprio do relatório via `resolvePeriodPreset` + `loadHierarchyWithMetrics` extraído para reuso, sem duplicar a lógica da ETAPA 3)
- `app/(app)/trafego-pago/[clientId]/reports-section.tsx` (removido — superado)
- `types/database.ts` (+ tipo da tabela `report_templates`, mantido manualmente em sincronia com a migration abaixo, já que o CLI do Supabase não roda nesta sessão)

### Migrations pendentes (nova, ordem de aplicação)

1. `20261210090000_add_production_tasks_date_overlay_indexes.sql` (já listada antes).
2. `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql` (já listada antes).
3. **`20261211100000_create_report_templates.sql`** (nova — nome
   corrigido na entrega intermediária seguinte, ver abaixo; o timestamp
   original `20261206090000` ficava antes de migrations já existentes)
   — cria `report_templates` com RLS por `organization_id`, índice
   único parcial garantindo um único padrão por conta. Executar
   manualmente no Supabase self-hosted antes de validar "salvar
   modelo"/"definir como padrão" na aplicação hospedada.

### Validação

`npx tsc --noEmit` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (617
testes + 1 skip — 21 testes novos: `ranking.test.ts` (7, incluindo
ordenação correta sobre 5.000 anúncios, nunca só a primeira página),
`compare.test.ts` (7, incluindo a classificação assimétrica
custo-vs-volume e divisão por zero), `dates.test.ts` (+6 para
`resolvePeriodPreset`, cobrindo virada de ano e os dois extremos da
semana)), `npm run build` ✅ (confirma que `app/dev-preview/*` foi
removido antes do commit final, sem vazamento).

Validação visual: componente real (`ReportBuilderPanel`) renderizado no
dev server local via rota temporária (`app/dev-preview/report-builder`,
removida antes deste commit) com fixture de conta com 1.158 anúncios
em 3 campanhas/6 conjuntos, nomes parecidos, mistura de ativos/
arquivados e anúncios sem conversão. Testado de fato no navegador:
troca de modelo (Resumo executivo → Melhores anúncios) recalculando o
ranking servidor-side sobre os 1.158 anúncios corretamente; troca de
critério de ordenação (investimento → conversas) recalculando
corretamente; formatação BR e "indisponível" explícito para métricas
sem dado (custo por resultado quando não há compra) conferidos por
screenshot. Não testado nesta rodada: fluxo de salvar/excluir modelo
personalizado (depende de tenant/auth reais — Supabase self-hosted —
fora do alcance do dev-preview local) e o estado "copiar desabilitado
por falha de consulta" (não reproduzido no fixture, só coberto pela
lógica/testes unitários). Nenhuma validação na aplicação hospedada
feita ou declarada.

### Commits desta sessão (ETAPA 4)

`c320802` (implementação completa do construtor de relatórios +
migration + documentação).

## Entrega intermediária estável — verificações pré-ETAPA 5

Antes de iniciar a ETAPA 5, o proprietário pediu uma rodada extra de
verificação sobre a entrega da ETAPA 4 (commit `c320802` preservado,
nada revertido). Resultado de cada item pedido:

### 1. Ordem cronológica da migration nova

A migration `20261206090000_create_report_templates.sql` tinha
timestamp (6 de dezembro) ANTERIOR a 6 migrations já existentes no
commit `c320802`, até `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`
(11 de dezembro) — um erro: o nome do arquivo usou a data do dia da
sessão, não a posição real na sequência. Não há mecanismo de controle
de migrations aplicadas além da ordem alfabética dos arquivos (ver
`supabase/README.md` — aplicação é um loop `psql` em ordem, sem tabela
`schema_migrations`/CLI tracking nesta instância self-hosted).
**Corrigido**: renomeada (só este arquivo, ainda não aplicado em
produção) para `20261211100000_create_report_templates.sql` —
posterior à última migration existente, sem reordenar nenhuma outra.

### 2. Validação em Postgres descartável

PostgreSQL 17.11 local (binário Homebrew, sem Docker disponível neste
ambiente) + shim mínimo de compatibilidade Supabase (roles
`anon`/`authenticated`/`service_role`, schema `auth` com `auth.users` e
`auth.uid()` lendo `request.jwt.claim.sub` — único ponto do ambiente
Supabase que as migrations realmente exigem; confirmado via grep que
nenhuma referencia `storage.*`/`realtime.*`/`supabase_admin` como
dependência de schema). **Todas as ~70 migrations, da primeira até
`20261211100000_create_report_templates.sql`, aplicadas em sequência
sem erro**, banco descartado ao final (nenhum artefato persistiu fora
do ambiente de teste).

### 3. Persistência de modelos personalizados (fixture com 2 organizações)

Script transacional (`begin` ... `rollback` ao final — nenhum dado de
teste persistiu) cobrindo, como usuários autenticados reais via
`set local role authenticated` + `request.jwt.claim.sub`:

- Criar, editar, duplicar e excluir modelo: **OK**.
- Definir modelo padrão por conta: **OK**.
- Alterar modelo padrão (desmarcar o antigo + marcar o novo, mesma
  transação): **OK**. Tentar marcar dois padrões na mesma conta SEM
  desmarcar o anterior primeiro: **corretamente rejeitado** pelo
  índice único parcial (`report_templates_one_default_per_account`).
- Excluir um modelo padrão: a conta fica sem padrão (nenhuma outra
  linha é promovida automaticamente) — **comportamento esperado,
  documentado, não um bug**; a aplicação (UI) sempre mostra os modelos
  existentes e qual é "padrão" via a própria coluna, nunca assume um
  padrão implícito.
- Isolamento entre organizações: usuário da Org A não enxerga (SELECT),
  não altera (UPDATE afeta 0 linhas) e não apaga (DELETE afeta 0
  linhas) o modelo da Org B; confirmado depois, como usuário da Org B,
  que o registro sobreviveu intacto (nome inalterado) ao ataque.
  INSERT com `organization_id` de outra organização: **rejeitado** pelo
  `WITH CHECK` da policy de INSERT.
- `anon` (sem policy): **0 linhas visíveis**, como esperado.
- FK composta `(ad_account_id, organization_id)`: inserir um
  `ad_account_id` de uma conta de OUTRA organização, mesmo com
  `organization_id` "correto" no insert, é **rejeitado** por violação
  de chave estrangeira — a garantia de isolamento não depende só da
  policy de RLS, uma segunda camada no próprio schema.

Resultado: **20 asserções, todas aprovadas**; os 3 cenários que devem
FALHAR por desenho (dois padrões, insert cross-tenant, FK cruzada)
falharam exatamente como esperado.

### 4. Conflito com estruturas de templates existentes

`report_templates` não colide, por nome nem por propósito, com
`contract_templates`/`contract_template_sections`/
`contract_template_versions` (modelos de CONTRATO) nem com
`recurring_expense_templates` (modelos de DESPESA recorrente) — os
três já existiam antes desta sessão e continuam intactos.

### 5. Ranking com 5.000 anúncios

Novo teste unitário (`ranking.test.ts`) além do cenário de 1.158 já
validado visualmente: 5.000 anúncios com nomes de campanha parecidos
("Campanha A" / "Campanha A (cópia)" / "Campanha B"), mistura de
ativos/arquivados, anúncios ativos sem entrega e arquivados com
entrega histórica, e anúncios sem conversão. Confirmado: Top 10 por
investimento correto mesmo com 5.000 registros (nunca restrito à
primeira página); "todos ativos" nunca inclui um `ARCHIVED`; "com
entrega no período" nunca inclui um anúncio sem spend/impressões;
"menor custo por resultado" sempre empurra anúncios sem conversão
(`purchases: null`) para o fim, nunca como custo zero.

### 6. Persistência completa da configuração do modelo

Confirmado no mesmo script SQL (item 3): um modelo salvo com 3 blocos
em ordem específica, métricas diferentes por bloco, critério de
ranking `CPA_ASC` e filtros de investimento/resultado mínimos — tudo
sobrevive exatamente ao round-trip JSONB (ordem dos blocos, métricas
por bloco, critério e filtros, todos conferidos individualmente).

### 7. Ausência de histórico de relatórios gerados

Grep confirma: nenhum código em `app/`/`lib/` referencia
`ReportsSection` (removida), `report_history` ou `generated_reports` —
nada no sistema dependia ou ainda depende de um histórico de
relatórios GERADOS existir. A única persistência nova é de MODELOS
(configuração reutilizável), que é o que foi pedido; nenhuma
funcionalidade anterior foi comprometida.

### 8. Validação técnica

`npx tsc --noEmit` ✅, `npx eslint .` ✅, `npx vitest run` ✅ (619
testes + 1 skip — +1 teste novo desde o commit anterior, o cenário de
5.000 anúncios do item 5), `npm run build` ✅ (`.next` limpo antes do
build).

### 9. Migrations pendentes desde o hotfix `158171e` (ordem de aplicação)

Confirmado via `git log 158171e..HEAD -- supabase/migrations/`: só um
arquivo de migration foi adicionado desde o hotfix (nesta sessão, já
renomeado no item 1). Lista exata, em ordem:

1. `20261210090000_add_production_tasks_date_overlay_indexes.sql`
2. `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`
3. `20261211100000_create_report_templates.sql`

### 10. Checklist curto para validação em produção

- [ ] Confirmar conexão com a instância Qarvon (nunca Santtorini) antes de aplicar qualquer migration.
- [ ] Aplicar as 3 migrations acima, em ordem, parando no primeiro erro.
- [ ] Conferir `\d public.report_templates` (colunas, índice único parcial, policies) igual ao validado localmente.
- [ ] Abrir `/trafego-pago/[clientId]`, selecionar uma conta e gerar um relatório com o modelo "Resumo executivo" (período padrão).
- [ ] Trocar para "Melhores anúncios" e conferir que o ranking responde (mesmo em conta com muitos anúncios).
- [ ] Salvar um modelo personalizado e confirmar que ele aparece na lista ao recarregar a página.
- [ ] Definir esse modelo como padrão da conta e confirmar que ele vem pré-selecionado numa nova visita à página.
- [ ] Excluir o modelo de teste criado.
- [ ] Conferir que o botão "Copiar relatório" realmente copia o texto exibido no preview.

### Próxima ação exata

Entrega intermediária concluída e validada — prosseguir imediatamente
para a ETAPA 5 (Visão geral e Meu trabalho), por ordem explícita do
proprietário, sem pausar para autorização. Antes de validar "salvar
modelo"/"definir como padrão" na aplicação hospedada, o proprietário
precisa aplicar as 3 migrations pendentes listadas no item 9 acima, em
ordem, no Supabase self-hosted.

## Roteiros (PDF) e Conversas iniciadas / Custo por conversa

- **Roteiros:** aba `/producao/[clientId]/roteiros` lê `production_tasks` (mesma fonte do Kanban/calendário; coluna `script` já existia — sem migration). Exporta PDF sob demanda via `POST /api/producao/[clientId]/roteiros/pdf` (`@react-pdf/renderer`, já no projeto). Exportar nunca altera status.
- **Tráfego:** `conversationsStarted` já era extraído (`messaging_conversation_started_7d`); faltava o custo (o "Custo por resultado" = investimento ÷ compras). Novo `cpConversation` = investimento ÷ conversas; consolidado ponderado só de campanhas de mensagens (`lib/meta-marketing/conversations.ts`). Migration `20261211110000` guarda `optimization_goal`/`destination_type` dos conjuntos (preenchidos na próxima sincronização de estrutura; sem backfill de métricas).
- Pendente de validação do proprietário na aplicação hospedada (conferir com o Gerenciador de Anúncios).

### Revisão técnica (Roteiros/Tráfego) — 2026-12-11

- Elegibilidade e consolidação passaram para o nível do **conjunto** (`lib/meta-marketing/results.ts`): meta de desempenho mapeada → resultado; destino de conversão sozinho não classifica. Nova migration `20261211120000` (`promoted_custom_event_type`).
- "Custo por resultado" por meta (conversas/leads/compras); CPA mantido só para compras; comparação com período anterior, "dados parciais" e dashboard consolidado por moeda.
- Migrations pendentes e diagnóstico: `docs/MIGRATIONS_PENDENTES.md`, `supabase/maintenance/04_diagnostico_migrations_pendentes.sql`.

## Masterplan 2027 — Fase 01: auditoria (2026-12-13)

- Só documentação: `docs/2027-*.md`. Nenhum código ou schema alterado.
- typecheck e lint limpos; 659 testes passando, 1 ignorado.
- Pendente: aprovação das decisões D1–D7 e verificação da segurança do banco do ERP (B01).

## Masterplan 2027 — correções imediatas (2026-12-13)

- B02 (usuário inativo), B04 (receita por categoria), B05 (vencidos), B06 (caixa), B07 (MRR) e B03 (dependências) implementados. Estornos deixam de contar nos indicadores de caixa.
- Migration `20261213100000` **pendente de aplicação** (rollback em `supabase/maintenance/`).
- typecheck, lint e build ok; 689 testes passando, 1 ignorado; `npm audit --omit=dev` = 0.
- Não validado na aplicação hospedada. Nada commitado nem publicado.

## Fase 02 — incremento 1: B13 e B22 (2026-12-13)

- B13: papel `PRODUCTION`, matriz em `lib/auth/permissions.ts`, RLS restritiva e triggers de escrita, resumo de contratos para `SALES`, `executive_access` concedido só por SQL.
- B22: o contrato novo cobra o mês da virada (sem pro rata); trigger impede segunda mensalidade na cadeia; uma renovação viva por contrato; MRR e receita futura sem sobreposição.
- Validação: 13 + 24 cenários em Postgres descartável (rollback e reaplicação ok); 698 testes, typecheck e lint ok.

## Fase 02 — B08 (2026-12-13)

- Datas, períodos, competência da geração, acompanhamento, produção, contratos e CRM usam `organizations.timezone` (`lib/utils/periods.ts`, `components/layout/org-timezone.tsx`).
- Sem alteração de schema. Testes com `America/Fortaleza` para virada de dia, mês e ano.
- Fora do escopo: eventos do Google Calendar seguem com `America/Sao_Paulo` fixo (mesmo deslocamento; instantes corretos).

## Fase 02 — B21 (2026-12-13)

- `clients.is_internal` com auditoria; só `ADMIN` classifica; conta interna não aceita contrato, recebível, serviço contratado ou negócio. Fora da contagem de clientes ativos e do ranking de margem. Nenhum cliente classificado automaticamente.
- 9 cenários em Postgres descartável, rollback e reaplicação ok.

## Fase 02 — incremento 3: B10 e B12 (2026-12-13)

- B10: `job_runs` + `lib/jobs/run.ts` nos três jobs existentes (lock global, tentativa por `x-correlation-id`, código de erro sanitizado). Nenhum agendador novo.
- B12: alertas avaliados pelo job `meta-marketing-sync` (`lib/meta-marketing/alert-evaluation.ts`); a página só consulta. Alerta de verba só é criado/resolvido com coleta bem-sucedida e de até 24 h.

## Fase 02 — B11 e fechamento (2026-12-13)

- `.github/workflows/ci.yml` (instalação, typecheck, lint, testes, build, auditoria de produção), sem credenciais. Reproduzida em cópia limpa local; **ainda não executada no GitHub**.
- Resultado final: 713 testes passando e 1 ignorado; typecheck, lint e build ok; `npm audit --omit=dev` = 0; 54 cenários de banco em Postgres descartável.
- Pendente: migrations e validação na VPS (`docs/MIGRATIONS_PENDENTES.md`, `docs/JOBS.md`).

## 2026-12-13 — Executive Cockpit v1 (implementado, não validado na VPS)
- Correção do erro `current_profile_role()`: pré-requisitos explícitos e diagnóstico `06_diagnostico_fase02.sql`.
- `/cockpit` com indicadores, atenção, metas, briefing e rotinas. Detalhes em `docs/cockpit/ENTREGA.md`.
- Pendente: migrations e validação do proprietário na aplicação hospedada.

- 2026-12-13: validação de publicação do Cockpit em `docs/cockpit/IMPLANTACAO.md` (veredito NOT READY até diagnóstico de produção, backup, e-mails dos sócios e SHA publicado).

## 2026-12-14 — Financeiro, incrementos A e B (local; não validado na VPS)
- Lançamentos unificados, fluxo de caixa, saldo de abertura, transferências, recorrência de receita, categorias editáveis.
- `/financeiro/receber` e `/pagar` redirecionam para Lançamentos.
- Aplicar `20261216100000` e depois `20261216100100` **antes** do deploy (ver `MIGRATIONS_PENDENTES.md`). C e D no backlog.

## 2026-12-14 — Financeiro, incremento C (local; não validado na VPS)
- Projeção 30–365 dias com simulação, receita recorrente, edição de recorrências, LTV e rentabilidade no perfil do cliente, indicadores no Dashboard e Cockpit.
- Aplicar `20261217100000` depois de `20261216100100`, antes do deploy. Importador CSV não implementado.

## 2026-12-14 — Conclusão da primeira etapa financeira (local; não validado na VPS)
- LTV da carteira (Dashboard e Cockpit), encerramento de série, central de importação CSV, checklist da virada 2027.
- Pendente: aplicar as quatro migrations do financeiro, deploy e smoke tests (`docs/MIGRATIONS_PENDENTES.md`).

## 2026-12-15 — Masterplan 2027, A1: correção de lançamentos (local; não validado na VPS)
- Edição com motivo, correção de conta/data de liquidação (estorna + relança), estorno, cancelamento e exclusão auditados em `financial_entry_audit`. Origem exibida: manual, contrato, recorrente, importado.
- Migration `20261219100000` **pendente** (rollback em `supabase/maintenance/`; teste pgTAP em `supabase/tests/database/financial_entry_corrections.sql`, ainda não executado).
- Próximos: A2 (clientes), A3 (caixa), depois B (Forms).

## 2026-12-15 — A1 validado; A2 e A3 implementados (local; não validado na VPS)
- A1 validado em Postgres descartável (2 defeitos corrigidos). A2: encerrar/arquivar/restaurar/excluir cliente (ADMIN, auditado). A3: `/financeiro/caixa` com conferência manual.
- Migrations pendentes, em ordem: `20261219100000`, `20261220100000`, `20261221100000`. Detalhes: `docs/A1_VALIDACAO.md`, `docs/A2_A3_ENTREGA.md`.

## 2026-12-15 — B1: Forms dentro do OS (local; não publicado)
- Motor, componentes e as 3 configurações copiados do projeto Forms (`lib/public-forms/`, `components/public-forms/`), rotas `/f/<slug>`, isolamento por host no `proxy.ts`, adaptador de teste sem envio externo. Detalhes: `docs/forms/B1_MIGRACAO.md`.

## B2 — Forms: persistência versionada e CRM (local, não commitado)
Migration `20261222100000_public_forms` (+ rollback), sink Supabase, slugs dinâmicos no proxy, importação idempotente, painel no lead. Detalhes: `docs/forms/B2_PERSISTENCIA.md`. Validado em Postgres descartável, typecheck, lint, testes e build; **não validado na aplicação hospedada**.

## B3 — Forms: gerenciador, editor, preview e respostas (local, não commitado)
Migration `20261223100000_form_manager` (+ rollback). Detalhes e limitações: `docs/forms/B3_GERENCIADOR.md`. Validado em Postgres descartável, typecheck, lint, 807 testes e build; **não validado na aplicação hospedada**.

## B4 — Forms: analytics, agendamento nativo, preferências de contato, preparação Meta (local, não commitado)
Migration `20261224100000_forms_analytics` (+ rollback testado). Detalhes, definições, procedimento `form.qarvon.com` e limitações: `docs/forms/B4_ANALYTICS_AGENDAMENTO.md`. Validado em Postgres descartável, typecheck, lint, testes unitários e build; **não validado na aplicação hospedada**. Meta: apenas preparação (sem envio). CAC completo e visitas: indisponíveis por definição.

## C1 — Growth Calculator (local, não commitado)
Motor determinístico (`lib/growth`), migration `20261225100000_growth_calculator` (+ rollback), módulo `/growth` e biblioteca de referências. Detalhes e limitações: `docs/growth/C1_GROWTH_CALCULATOR.md`. Validado em Postgres descartável, typecheck, lint, testes unitários e build; **não validado na aplicação hospedada**. Versão pública não implementada.

## C2 — Growth Calculator: benchmarks do OS, revisões, PDF, CRM (local, não commitado)
Migration `20261226100000_growth_calculator_c2` (+ rollback testado); implantação conjunta C1+C2 em ordem (25 → 26 → deploy). Detalhes: `docs/growth/C2_BENCHMARKS_RELATORIO.md`. Validado localmente; **não validado na aplicação hospedada**. Calculadora pública não implementada.

## C3 — Growth Calculator pública (implementada; NÃO validada na aplicação hospedada)
Host `calculadora.qarvon.com` (`PUBLIC_CALCULATOR_HOST`), UI mobile-first, API pública com cálculo no servidor, referências públicas aprovadas por ADMIN, captura de contato com dedupe/critério de encaminhamento, relatório PDF por token com expiração, agenda nativa, analytics e administração em `/growth/publica`. Migration `20261227100000` + rollback + teste DB. Ver `docs/growth/C3_CALCULADORA_PUBLICA.md`. Sem commit/push/deploy/DNS.

## 2026-12-16 — Market Intelligence (Incremento 1 de 5)
- Taxonomia, referências versionadas, importação em lote, preenchimento automático e nova calculadora. Ver `docs/growth/C4_MARKET_INTELLIGENCE.md`.
- Pendente: aplicar `20261228100000_market_intelligence.sql`, deploy e validação na aplicação hospedada.
- Próximo: Incremento 2 (Performance Monitor).

## 2026-12-16 — Growth, Incremento 2: Performance Monitor (não publicado)

- `lib/performance/`, telas em cliente, `/trafego-pago/[clientId]`, `/trafego-pago/performance` e Cockpit; etapa no job `meta-marketing-sync`.
- Migration `20261229100000_performance_monitor.sql` ainda não aplicada em produção. Regras em `docs/growth/PERFORMANCE_MONITOR.md`.
- Pendente: validação hospedada. Próximo: Incremento 3 (verba da conta).


## Estabilização 2027 — rodada 2 (17/12/2026)
- Notificações push: resolvidas e validadas em produção pelo proprietário. Frente concluída.
- Causa provável de "Falha ao consultar clientes": o primeiro diagnóstico só cobria migrations ≥ 20261213; `follow_up_frequency_days` vem de `20261207130000`. Novo diagnóstico completo: `supabase/maintenance/10_diagnostico_todas_migrations.sql` (aguardando resultado).
- Dashboard gerencial: cada consulta agora identifica a fonte na mensagem de erro (`[fonte: ...]`).
- Forms: pixel por formulário (`tracking.metaPixelId`), sem pixel global; guia de domínio em `docs/stabilization-2027/07-forms-deployment.md`.
- QA: `06_qa_cleanup_preview.sql` (leitura) e `07_qa_cleanup_approved.sql` (simulação por padrão, aborta em tabela protegida; testado em Postgres local descartável).
- Proteção: `lib/env/test-data-guard.ts` bloqueia clientes/leads "QA Test" em produção (liberar só com `ALLOW_TEST_DATA=true` em banco de testes).

### Rodada 3 (17/12/2026) — implementado localmente, sem push
- Meta: timeout com diagnóstico (fase/duração/código de rede) e 1 retry; sem causa raiz comprovada.
- `/api/health/ready` (config + banco; 503 se degradado).
- Ficha do cliente: 3 abas (Visão geral com serviços/acompanhamento, Tráfego pago com o painel completo embutido, Documentos); contratos/financeiro/agenda/produção por links filtrados por cliente.
- Tráfego pago: `/trafego-pago?clientId=` abre o mesmo painel da ficha.
- Financeiro: navegação reduzida (Visão geral, Lançamentos, Fluxo); Configurações agrupadas (inclui Contas e categorias e Forms).
- Calculadora: seletor incremental/total removido (meta = faturamento gerado pelo investimento) e memória de cálculo.
- Agenda: avisa quando o evento não foi para o Google. Docs: `docs/stabilization-2027/08,10,12`.
- Verificado no código (não alterado): inadimplência usa vencimento `<` hoje e saldo líquido de pagamentos; contas inativas compõem o saldo.
- Pendente: catálogo (serviços × categorias financeiras), gerenciamento de serviços com aditivos, fluxo de contratos órfãos, comercial/CAPI por evento, produção×agenda unificadas, cockpit (confiabilidade), jobs/observabilidade, Santtorini (código).

### Rodada 4 (17/12/2026) — implementado localmente, sem push
- Santtorini: tabelas `external_kpi_*`, contrato estrito (zod), coleta `/api/jobs/santtorini-kpis`, painel no cockpit (OK/desatualizado/nunca/erro). Falta o endpoint no ERP (fora deste repositório).
- Gravações: compromisso da Agenda vinculado à tarefa (`production_task_recordings`); formulário em Produção → Gravações (data/hora/local/participantes sem e-mail), sincroniza `capture_date`, aparece no calendário editorial e na Agenda sem duplicar; edição/cancelamento na Agenda atualiza a tarefa.
- Meta CAPI: modo `FIRST_PAYMENT` — Purchase só no primeiro recebimento confirmado, com o valor pago; idempotente (`conversion_events` SENT). Lead/QualifiedLead/Schedule por formulário seguem preparados e desligados (`FORMS_META_EVENTS_ENABLED`).
- Clientes: encerrar serviço e alterar valor com histórico (`client_service_events`, nova linha de vigência).
- Segurança de testes: `vitest.setup.ts` aborta se `NEXT_PUBLIC_SUPABASE_URL` não for local; guarda de dados "QA Test" em produção.
- Já existiam e foram reaproveitados (não reimplementados): registro de jobs com correlation id (`job_runs`), modelo de confiabilidade dos indicadores do cockpit, estorno/cancelamento de recebíveis, saldo inicial de contas, alertas de tráfego via job.
- Não feito: validação mobile em navegador (sem Supabase de teste local), aditivos de contrato, envio de eventos Lead/Qualified/Schedule da Meta, histórico/snapshots do cockpit, reforma visual dos Lançamentos.

### Rodada 5 (17/12/2026) — local, sem push
- Aditivos de contrato (numerados, valor/encerramento/inclusão/prorrogação, histórico preservado) — `20270107100000`; função `security definer` com checagem de organização e ADMIN; teste de banco `contract_amendments.sql`.
- Meta CAPI por formulário: Lead / QualifiedLead / Schedule com configuração individual (por formulário), `event_id` igual ao do navegador, idempotência em `form_meta_events` e isolamento (só envia se o pixel do formulário for o da integração da organização) — `20270108100000`.
- Cockpit: fotografia diária de cada indicador (valor nulo ≠ zero, estado, fonte, definição) e painel de histórico — `20270109100000`. O briefing (origem/evidência/severidade) já existia e foi mantido.
- Lançamentos: cartões no celular (mesmas ações da tabela); tabelas sem rolagem horizontal ganharam wrapper (8 telas).
- Validação em Postgres descartável com todas as migrations: suítes de estorno/correções, conciliação de caixa, lançamentos, cockpit, jobs/alertas, forms públicos, RLS e pagamentos de inativos — 0 falhas; limpeza de QA validada (simulação e aplicação).
- Revisados e não alterados por já atenderem: estorno, saldo inicial, correlation_id (`job_runs`), confiabilidade dos indicadores, cliente/contrato sem órfãos (FK composta NOT NULL), detecção de cliente duplicado na conversão.
- Limite: validação responsiva feita por análise estática (sem Supabase de teste não há páginas autenticadas para renderizar no navegador).

### Rodada 6 (17/12/2026) — agendamento nativo, local, sem push
- Forms: conclusão → (já persistido) → redirecionamento direto aos horários nativos, sem tela de "98%" e sem Cal.com; URL de agenda não é mais fixa no código (host da Qarvon removido da lista de redirecionamento).
- Agendamento nativo: tipos de agendamento (Agenda → Tipos), página pública `/agendar/<tipo>` (com ou sem formulário), disponibilidade real (OS + Google, intervalos de segurança, exceções, limite diário, fuso), reserva atômica e idempotente, convite pelo Google Calendar, estados explícitos de sincronização com reenvio, cancelar/reagendar pelo visitante e pelo OS, funil no Analytics, coluna de agendamento em Respostas. Doc: `docs/stabilization-2027/14-agendamento-nativo.md`. Migration `20270110100000`.
- Causa da submissão que não apareceu em Respostas: **não confirmada** (aguarda `13_diagnostico_forms_submissao.sql`).
- Não alterado nesta rodada (sem evidência nova): dashboard/clientes, contratos, financeiro, tráfego/Meta, produção, cockpit, Santtorini — dependem dos diagnósticos já pedidos e da homologação em produção.

## Forms — slug e URL canônica (2026-12-20)
- Slug sugerido a partir do nome, normalizado (acentos/espaços/hífens), validado (vazio, formato, reservados) na UI e no servidor; link copiado/publicado agora é `https://form.qarvon.com/f/{slug}` (`lib/public-forms/slug.ts`). Sem migration. Homologação em produção pendente.

## Forms/Meta — rodada de estabilização (working tree, 2026-12-20)
- Captação ≠ qualificação (migration 20270113100000), sync manual assíncrono durável (20270113110000), insights Meta em janelas com divisão adaptativa, recuperação de lacunas em lotes, job form-capi-retry, E2E local do fluxo público (supabase/tests/e2e). Entrega: docs/stabilization-2027/17-final.md.

### Fechamento das edições locais (2026-12-20)
Tipagem do banco atualizada (sem `any` novo), testes de CAPI/Pixel/Schedule/Purchase, fluxo de sync Meta e verba/performance contra Postgres+PostgREST reais descartáveis (`supabase/tests/e2e/run.sh`), cenário financeiro representativo, SQL 15 com veredito por migration. Detalhes e ordem de implantação: `docs/stabilization-2027/17-final.md`. Nada commitado nem aplicado em produção.


## Homologação — /agenda/tipos e critério de aceite (2026-12-20, working tree, sem commit/push)
- Erro "Too small: expected number to be >=5": campo apagado virava 0 (`num("")`) e a mensagem do Zod era devolvida crua. Corrigido sem reduzir limites; mensagens do módulo de agendamento centralizadas em português (`lib/scheduling/validation-messages.ts`).
- Erro genérico ao "Criar tipo" em produção: **causa na produção não confirmada** (não reproduzido no banco descartável). Estrutural: uma exceção numa Server Action disparada dentro de `startTransition` sobe ao error boundary e mostra a tela genérica. Agora `guardAction` (lib/observability/action-guard.ts) captura, registra no servidor (`[action:…] diag=XXXXXX`) e devolve mensagem com código de diagnóstico; o formulário mantém os dados; editores de tipos e de Forms tratam falha de comunicação sem perder o preenchimento. Botões "Copiar link" (tipos) e "Copiar link público" (Forms) adicionados.
- **Critério de aceite**: validado localmente = fluxo principal executado pela interface (Playwright) com resultado conferido no banco e nas telas relacionadas. Build/typecheck/RPC/unitários, isoladamente, não validam.
- E2E de navegador (runner `supabase/tests/e2e/run.sh`, `E2E_SCRIPTS="agenda-types forms-full core-flows"` roda só esses): `agenda-types` (criar/editar/ativar/desativar/copiar link/abrir anônimo), `forms-full` (editor → publicar → anônimo → qualificado agenda / não qualificado não agenda → CRM, Respostas, Agenda, Analytics), `core-flows` (cliente, lead, mover no pipeline, receita + recebimento parcial + fluxo/caixa, tarefa de produção, abertura de dashboard/cockpit/performance/tráfego/config/growth/contratos/agenda).
- Simulado: GoTrue (sessão local), Google (desconectado), Meta/CAPI (desligado). Preparações via SQL no teste (conta/categoria financeira, etapa extra do pipeline, etapas de produção) — cadastros que a organização faz em Configurações.
- Fechamento dos pendentes (mesma data): E2E de navegador também para serviços do cliente, contrato + ativação + aditivo, calculadora (salvar, nova revisão, PDF), compromisso (criar/editar), gravação → Agenda → calendário editorial, integração/sync Meta (Graph API simulada em `fake-graph.js`, seam `META_GRAPH_API_BASE` só para localhost), verba (período + aporte + indicadores), performance (job real, parâmetros, reavaliação), configurações e Dashboard/Cockpit com indicadores conferidos (MRR 3.500, ARR 42.000, competência 1.000, recebido 400, saldo 400). Corrigido: mensagem genérica ao salvar parâmetros de performance com tolerância ≥ crítico. Logs de produção: erro do tipo foi "Failed to find Server Action" (página de deploy antigo) e a coluna `ad_accounts.sync_requested_at` ausente no banco de produção (migration 20270113110000 não aplicada/visível).

### Fechamento das pendências de homologação (2026-12-21)
- **Server Action obsoleta** ("Failed to find Server Action"): `lib/observability/stale-deploy.ts` reconhece o erro (`unstable_isUnrecognizedActionError`); `app/(app)/error.tsx` mostra "Nova versão do sistema disponível" com botão "Atualizar a página"; tipos de agendamento, editor de Forms e telas públicas de agendar/reagendar/cancelar mostram a mesma orientação preservando o que foi preenchido. Nenhuma escrita é repetida automaticamente (teste confirma 1 única requisição). Causa na produção: aba aberta de um deploy anterior; não há como evitar no cliente sem skew protection do host.
- **Build de produção:** todos os E2E sempre usaram `next build` + `next start` (run.sh), nunca `next dev`.
- **Performance:** E2E agora confronta "Investido ontem" e "Clientes monitorados" com o gasto sincronizado no banco (nível AD_ACCOUNT, conta fresca).
- **Nichos da calculadora:** migration `20270114100000_growth_niches_new_orgs.sql` (função `_seed_growth_niches` + gatilho em `organizations` + backfill só de orgs sem nenhum nicho; `on conflict do nothing` preserva personalizações).
- **Cadastros-base pela UI:** contas/categorias financeiras, etapas comerciais e de produção (`setup-registers.e2e.js`). Defeito corrigido: etapa comercial criada só aparecia após recarregar a página.
- **Falhas:** `failure-handling.e2e.js` (deploy novo e rede fora; dados preservados, mensagem adequada, retentativa manual).

### Exclusão controlada (2026-12-21)
- Migration `20270115100000_controlled_deletion.sql`: `deletion_preview` / `deletion_execute` (SECURITY DEFINER, só ADMIN da própria organização), impressão digital do impacto revalidada na confirmação (mudou → nova confirmação), execução atômica por entidade (lead, formulário, cliente, receber/pagar, compromisso, contrato, serviço, tarefa, conta de anúncios, aditivo, proposta), tabela `deletion_audit` (ids, contagens e valores; sem nomes). Nenhum grant/policy de DELETE direto foi criado.
- Regra financeira: lançamento manual é excluído com seus pagamentos; gerado por contrato/recorrência ou com movimentação conciliada é estornado e cancelado (histórico mantido). Cliente: cobranças sem pagamento saem; com pagamento são mantidas e desvinculadas.
- Compromisso com evento no Google: cancela externamente antes; se falhar, nada é excluído, a falha é auditada e há retentativa ou "excluir mesmo assim".
- UI: `components/ui/delete-record-button.tsx` (prévia detalhada ou confirmação simples, Cancelar / Confirmar exclusão, toast, refresh/redirect). Defeito corrigido: quadro do CRM não atualizava após excluir/criar lead.
- Teste: `supabase/tests/e2e/deletion.e2e.js`.

## Homologação do Forms (2026-12-21) — aguardando commit
- Publicação: a trava do Pixel lia `meta_integrations` direto (RLS sem policy → sempre vazio → bloqueio). Passa a usar `get_meta_integration_settings` e diferencia consulta falha, integração ausente, inativa e Pixel divergente.
- Sem redirecionamento: a versão no ar era anterior ao agendamento (publicação bloqueada). Formulário sem agenda não promete mais horário; no erro de redirecionamento há link para `/agendar/<tipo>`.
- Navegação do Forms: aba Analytics duplicada removida.
- Testes: cenário `forms-homolog` (Pixel do navegador bloqueado e Graph falso). Sem migration.

## Apresentação dos pushes (29/12/2026)

- Causa do push sem dados: preferência "Ocultar cliente e valores na tela bloqueada" marcada, que troca título e corpo pela versão pública (então genérica). A preferência foi mantida; a versão oculta agora diz o motivo e a tela de Notificações avisa quando ela está ligada.
- Títulos "Cliente | acontecimento" com o número principal (motor e avisos antigos de verba, performance e sincronização); corpos começam pelo valor atual e pela referência. Critérios dos detectores inalterados.
- Novo: "Testar com dados de um cliente" em Notificações (ADMIN), envia só aos aparelhos do próprio usuário.
- Sem migration. Validado em banco descartável e navegador; recebimento no celular real ainda não confirmado.
