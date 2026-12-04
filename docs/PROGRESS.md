# Qarvon OS — Progress

Atualizado ao final de cada etapa (`CLAUDE.md` §16). Formato: última
etapa concluída, etapa atual, funcionalidades implementadas, arquivos
relevantes, testes executados, pendências, bloqueios externos, próxima
tarefa recomendada.

---

## Última etapa concluída

**Fase 2 — Meta Marketing API: cliente real, sincronização evoluída,
verba, dashboard individual, relatórios, alertas e UI completa (Etapa D,
continuação)** — 2026-12-04.

## Etapa atual

Nenhuma — fim do escopo coberto nesta sessão (Fases 0-1 completas, Fase 2
com a UI completa do módulo de tráfego pago implementada e testada, só
faltando conectar a credenciais reais da Meta e a uma instância Supabase
real). Próximas fases (Produção, evolução de CRM, Agenda, Contratos,
Financeiro) têm só requisitos registrados em `docs/specs/04-08`, conforme
pedido no briefing original (não implementar fases futuras sem
solicitação — `CLAUDE.md` §1/§3).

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

## Pendências reais

- Mapeamento de campos/`action_types` da Marketing API ainda não foi
  validado contra uma chamada real (sem app Meta for Developers
  configurado de fato — `docs/META_SETUP.md` já documenta como fazer
  isso quando houver credenciais).
- Execução periódica da sincronização (cron/fila chamando
  `listAdAccountsDueForSync`): não implementada — decisão consciente de
  escopo para a escala atual (~8 clientes), sincronização é sempre manual
  por enquanto.
- Botão de importação histórica (`runHistoricalImport`, já implementado e
  testado) não tem UI — só a sincronização incremental tem botão
  ("Sincronizar agora").
- Persistência/deduplicação de alertas entre execuções: `dedupeAlerts`
  só colapsa duplicatas dentro de uma mesma renderização da página — não
  existe tabela de histórico de alertas já disparados/reconhecidos
  (exigiria decisão de design própria, não aproximada silenciosamente).
- Histórico de otimizações não exibe "quem registrou" (nome do
  responsável) — exigiria juntar `optimization_logs` com `profiles`, não
  implementado nesta sessão.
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
  sessão reais nesta sessão — incluindo as duas rotas novas desta
  continuação (`/configuracoes/integracoes/meta-marketing` e
  `/trafego-pago/[clientId]`), que só foram validadas por
  typecheck/lint/testes unitários e `npm run build` (produção, rotas
  registradas corretamente).
- App Meta for Developers para a Marketing API não existe ainda —
  bloqueia qualquer chamada HTTP real (`docs/META_SETUP.md` documenta o
  passo a passo para quando existir).

## Próxima tarefa recomendada

Quando a nova instância Supabase existir: rodar todas as migrations
(`supabase/migrations/20261204100000..110300`) e os testes pgTAP
(`supabase/tests/database/*.sql`) contra ela, regenerar `types/database.ts`
com `supabase gen types` (conferir contra o regen manual desta sessão) e
então validar visualmente, com sessão autenticada de verdade, as duas
telas novas desta continuação
(`/configuracoes/integracoes/meta-marketing`, `/trafego-pago/[clientId]`)
em light/dark mode. Em paralelo ou depois: seguir `docs/META_SETUP.md`
para criar o app Meta for Developers real, validar o mapeamento de
campos/`action_types` contra uma resposta real da API, e então rodar a
primeira sincronização de verdade. Fases 3+ (Produção, CRM evolution,
Agenda, Contratos, Financeiro) só têm requisitos registrados em
`docs/specs/04-08` — aguardando solicitação explícita antes de
implementar.
