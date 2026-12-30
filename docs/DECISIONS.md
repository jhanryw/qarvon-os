# Qarvon OS — Decisões técnicas

Registro de decisões tomadas durante a reestruturação (Qarvon OS 2.0),
quando o briefing deixou espaço de implementação a definir. Ordem
cronológica, mais recente no topo de cada seção.

## Etapa A — Documentação

1. **Visão/Roadmap antigos foram substituídos, não deletados do histórico.**
   `docs/VISION.md`, `docs/PRODUCT.md` e `docs/ROADMAP.md` continuam
   existindo nos mesmos arquivos (sem duplicar documentação), mas seu
   conteúdo foi reescrito para refletir o novo escopo (gestão operacional
   completa). O CRM e o Financeiro deixam de ser "os dois domínios do
   sistema" e passam a ser módulos (Fase 4 e Fase 7) dentro de um sistema
   maior. Nenhum código foi descartado por essa mudança — é só
   reposicionamento de produto.
2. **`CLAUDE.md` reescrito para ~130 linhas**, removendo a regra antiga que
   proibia "gestão operacional de clientes" (seção 22 antiga) e
   referenciando `docs/specs/*` por fase em vez de embutir todas as regras
   de domínio no arquivo raiz — objetivo é não carregar contexto
   desnecessário em toda sessão.
3. **Especificações por fase ficam em `docs/specs/`** (uma por módulo do
   novo roadmap), contendo requisitos — não implementação especulativa.
   Fases 4-8 (CRM evolution, agenda, contratos, financeiro, expansões)
   registram requisitos apenas; não são implementadas nesta sessão.

## Etapa B — Design system

1. **Não instalar shadcn/ui nesta sessão.** Os 7 componentes em
   `components/ui/` (button, card, input, label, select, sheet, textarea)
   já cobrem as necessidades atuais; migrar para shadcn agora seria trocar
   uma base funcional sem ganho demonstrado (regra `CLAUDE.md` §16/§19).
   Reavaliar apenas se um componente complexo (ex.: combobox, data table
   com sort/filter nativo) se tornar necessário e a construção manual for
   claramente mais cara.
2. **Tokens via CSS custom properties em `app/globals.css`**, consumidos
   pelo Tailwind v4 (`@theme`), não um arquivo de config JS separado —
   Tailwind 4 é CSS-first. Permite dark mode via `[data-theme="dark"]`
   sem duplicar classes utilitárias.
3. **Paleta neutra + um accent color** (azul — mesma família usada em
   links/CTAs do Linear, sem copiar seus valores exatos de hex): neutros
   em escala de 11 tons (50-950), accent em 6 tons, mais `success`,
   `warning`, `danger` com 1 tom "surface" e 1 "text" cada — suficiente
   para estado de badges/alerts sem criar uma paleta especulativa maior
   que o uso atual.

## Etapa C — Clientes

1. **CNPJ/CPF, telefone e CEP como `text`, não tipos especializados.**
   Validação de formato fica inteiramente no schema Zod (camada de
   aplicação), não em `CHECK` constraints do Postgres — mais simples de
   evoluir (ex.: aceitar CPF de pessoa física sem renomear coluna) e
   consistente com `leads.whatsapp`, que já segue o mesmo padrão.
2. **Serviços contratados = tabela própria (`client_services`), não enum
   fixo em `clients`.** O briefing pede explicitamente "entidades
   relacionais" permitindo múltiplos serviços por cliente com condições
   diferentes (valor, periodicidade, vigência) — um enum não suportaria
   isso.
3. **Catálogo de tipos de serviço (`service_types`) como tabela seedada,
   não enum do Postgres.** Diferente de `pipeline_stage_type`/
   `lead_temperature` (que são semântica fixa do produto), a lista de
   serviços oferecidos pela agência é uma configuração de negócio que
   pode crescer (ex.: "Design" hoje, outro serviço depois) sem precisar de
   migration para adicionar um `enum` value.
4. **Sem RBAC novo.** Mantido `profiles.role` (`ADMIN`/`SALES`) sem
   adicionar papéis para Yasmim/Heitor — o briefing pede explicitamente
   acesso irrestrito a todos os módulos internos nesta fase, só
   preservando a estrutura (role existente) para restrição futura.

## Etapa D — Fundação tráfego pago

1. **Sem chamada HTTP real à Meta Marketing API nesta sessão.** Não existe
   app Meta for Developers configurado; construído apenas o contrato de
   tipos, cálculos de verba (puros, testáveis) e o esqueleto de
   sincronização (idempotente, com `sync_log`), consumindo respostas
   simuladas em teste. Ver `docs/specs/03-meta-marketing.md` para o que
   falta quando a credencial existir.
2. **Tabela de métricas diárias, não "métricas atuais" na campanha.**
   `ad_metrics_daily` guarda uma linha por (entity_type, entity_id, date),
   nunca sobrescrita por "última sincronização" — permite reconstruir
   qualquer período sem somar indevidamente alcance/frequência (não
   aditivos) entre dias.
3. **`status` das entidades Meta (`ad_accounts`, `campaigns`, `ad_sets`,
   `ads`) é `text`, não um enum do Postgres.** Os valores reais que a
   Marketing API retorna para account/campaign/ad status não foram
   validados contra a documentação vigente nesta sessão
   (`docs/specs/03-meta-marketing.md` §10) — um enum fixaria valores
   adivinhados no schema. Gravar o texto como a API retorna e revisar
   quando o mapeamento de campos for validado antes da leitura real.
4. **`ad_metrics_daily.entity_id` é polimórfico (sem FK própria).** Uma
   linha pode se referir a uma conta, campanha, conjunto ou anúncio
   conforme `entity_type` — uma FK composta não serve para múltiplas
   tabelas-alvo. `ad_account_id` (sempre preenchido, inclusive em linhas
   de nível conta) é a FK real para RLS/tenant-safety; `entity_id` é só a
   chave de agrupamento dentro da conta.
5. **Prevenção de sobreposição de `budget_periods` para a mesma conta não
   é uma constraint de banco nesta sessão.** Exigiria denormalizar datas
   na tabela de junção `budget_period_accounts` ou um trigger dedicado —
   não construído sem nenhum fluxo de cadastro de verba ainda (só a
   fundação de cálculo). Validar na aplicação quando o CRUD de
   `budget_periods` for implementado (registrado também na migration
   `20261204101100_create_budget_periods.sql`).
6. **Soma de métricas aditivas trata `null` como "não contribui", não como
   inexistente — a menos que NENHUMA linha tenha o dado.**
   `sumAggregatedMetrics` (`lib/meta-marketing/budget.ts`) retorna `null`
   para uma métrica só quando todas as linhas do período são `null`
   naquele campo; havendo ao menos uma linha com valor, soma os valores
   conhecidos. Escolhido porque descartar o período inteiro por um único
   dia sem o dado seria pior aproximação do que uma soma parcial — mas a
   ausência total continua explícita (nunca vira 0).
7. **Indicadores derivados (CPM, CPC, CTR, CPL, CPA, ROAS) usam divisão seguro
   que retorna `null`, nunca `0` ou `Infinity`, quando o numerador é
   ausente ou o denominador é ausente/zero.** Uma taxa "zero" (ex.: CTR
   calculado com cliques = 0) e uma taxa "indefinida" (sem impressões para
   dividir) são informações diferentes — nunca confundir as duas na UI.

## Etapa D (continuação) — Cliente real da Marketing API

Auditoria de reaproveitamento open source completa em `docs/REFERENCES.md`
antes das decisões abaixo.

1. **Cliente HTTP próprio (`fetch` nativo), não o SDK oficial
   `facebook-nodejs-business-sdk`.** A SDK traria 6 dependências novas e
   ~1000 classes geradas para todo o Graph API, quando usamos ~5 operações
   só leitura; mais importante, a própria SDK **não implementa**
   retry/backoff/rate-limit (confirmado lendo `src/exceptions.js` do
   pacote) — teríamos que escrever essa camada de qualquer forma, por
   cima da SDK. Sem ganho real, custo de dependência maior
   (`CLAUDE.md` §13/§17).
2. **Sem modo assíncrono de insights (`report_run_id`/polling) e sem
   auto-throttle por header `x-fb-ads-insights-throttle` nesta sessão.**
   Padrão estudado no connector `source-facebook-marketing` do Airbyte
   (`docs/REFERENCES.md`); é a forma recomendada para contas de alto
   volume, mas adiciona bastante complexidade (gerenciamento de job
   assíncrono, polling, timeout de job) sem benefício demonstrado para
   ~8 contas de cliente. `GET` síncrono em `/{id}/insights` com paginação
   simples é suficiente nesta escala (`CLAUDE.md` §14 — medir antes de
   otimizar). Reavaliar se o volume real exigir.
3. **Classificação de erro retryable segue os códigos documentados do
   Graph API, confirmados contra o connector do Airbyte** (não
   inventados): rate limit = códigos `4, 17, 32, 613, 80000-80006, 80008`;
   erro OAuth transitório = código `2`; connection reset = código `104`;
   HTTP 500/503 = transitório. Token inválido/expirado (código `190`,
   tipo `OAuthException`) e erro de permissão nunca são retentados — são
   `AppError` de configuração, expostos ao usuário para reautenticar.
4. **`ad_accounts.status` grava o texto do código numérico
   `account_status` da API** (ex.: `1` → `"ACTIVE"`, `2` → `"DISABLED"`),
   usando a tabela de códigos documentada pela Meta (estável há anos,
   confirmada contra o schema do connector Airbyte, que declara o campo
   como inteiro). Código não mapeado grava `"UNKNOWN_<código>"` em vez de
   ser descartado ou mapeado para um valor adivinhado — nunca inventar
   silenciosamente.
5. **`campaigns`/`ad_sets`/`ads` gravam `effective_status`, não
   `status`.** A API expõe os dois: `status` é o configurado pelo
   usuário, `effective_status` reflete o estado real (considera
   esgotamento de verba, revisão, agendamento) — mais útil para um
   dashboard operacional (`docs/specs/03-meta-marketing.md` §6).
6. ~~Métricas de conversão somam uma lista de `action_type` candidatos~~
   — **CORRIGIDO na auditoria técnica** (ver "Etapa D (auditoria +
   automação)" abaixo, item 1): usa o PRIMEIRO candidato presente, nunca
   soma. A redação original estava errada — candidatos da mesma métrica
   são facetas alternativas do mesmo evento, não categorias aditivas.
7. **Importação histórica limitada a 1123 dias (~37 meses) por conta,
   dividida em janelas de 90 dias por chamada.** A própria API rejeita
   `time_range` além de 37 meses (documentado no connector Airbyte); 90
   dias por chamada é um valor conservador para manter o payload de cada
   resposta pequeno, sem relação com nenhum limite oficial documentado
   (decisão de implementação, ajustável).
8. **Resincronização incremental sempre recua uma "janela de
   atribuição"** (`ATTRIBUTION_LOOKBACK_DAYS = 28`, mesmo valor default
   do connector Airbyte) **a partir do último dia sincronizado**, em vez
   de continuar estritamente do dia seguinte — dados de atribuição do
   Meta podem mudar retroativamente (`docs/specs/03-meta-marketing.md`
   §4). Upsert idempotente (`unique (organization_id, entity_type,
   entity_id, date)`) garante que isso nunca duplica linha.
9. **`ad_accounts.client_id` passou a ser `nullable`** (correção na
   própria migration `20261204100500_create_ad_accounts.sql`, nunca
   aplicada em produção — `CLAUDE.md` §4 permite editar migration não
   aplicada). A primeira versão exigia `client_id` desde a criação, mas o
   fluxo real pedido (`docs/specs/03-meta-marketing.md` §10: "listar
   contas disponíveis" → "vincular conta a cliente" → "desvincular
   conta") precisa de um estado intermediário (conta importada, ainda não
   vinculada) e de poder desvincular sem apagar `ad_metrics_daily` já
   sincronizado para aquela conta.

## Etapa D (auditoria + automação)

Correções da auditoria técnica (commit `78cd1c2`) e decisões da
automação da sincronização periódica/alertas/histórico desta etapa.

1. **`pickActionValue` passou a usar o PRIMEIRO `action_type` candidato
   presente na resposta, nunca a soma de vários.** A decisão original
   (item 6 acima, Etapa D continuação) estava errada: candidatos da
   mesma lista (ex.: `purchase`/`omni_purchase`/
   `offsite_conversion.fb_pixel_purchase`) podem aparecer simultaneamente
   no mesmo `actions[]` representando o MESMO evento em granularidades
   diferentes — somá-los contava o mesmo resultado mais de uma vez.
   Também removido `onsite_conversion.messaging_first_reply` da lista de
   "conversa iniciada": é um evento de ciclo de vida diferente (resposta
   à conversa, não o início dela). Ainda não validado contra uma resposta
   real da API (`docs/PROGRESS.md` — pendência real).
2. **Toda leitura/escrita de `sync.ts`/`mutations.ts` usada por caminhos
   sem sessão de usuário (varredura cron, qualquer fluxo que cruze
   organizações) usa `createAdminClient()` (service role), nunca o client
   de sessão.** O client de sessão aplica RLS por `auth.uid()` — correto
   para a UI interativa (um usuário só vê/edita sua própria organização),
   mas incompatível com uma varredura que precisa, pela própria natureza
   do job, ler/gravar em todas as organizações sem um usuário autenticado
   no contexto. `organization_id` nesse caminho nunca vem da requisição:
   vem de `ad_accounts.organization_id`, já persistido (`CLAUDE.md` §4/§5).
3. **`TrustedSyncContext` (`organizationId` + `organizationTimezone`)
   como parâmetro opcional final de `startSync`/`finishSync`/
   `runIncrementalSync`/`runHistoricalImport`, em vez de duas versões
   paralelas das mesmas funções.** Quando omitido, resolve via
   `getTenantContext()` (sessão) — comportamento interativo inalterado.
   O endpoint de job (sem sessão) passa o contexto explicitamente,
   resolvido por `listAllAdAccountsDueForSync` (admin client, todas as
   organizações). Evita duplicar a lógica de sincronização entre os dois
   caminhos (`CLAUDE.md` §9).
4. **Lock de concorrência do `sync_log` (índice único parcial, só uma
   linha `RUNNING` por `ad_account_id`) mais recuperação de lock
   travado (`STALE_SYNC_LOCK_TIMEOUT_MINUTES = 30`) já são suficientes
   para o endpoint de job chamado por um agendador externo — nenhum lock
   adicional foi construído.** Duas invocações sobrepostas do endpoint
   (ex.: agendador disparou de novo antes da sincronização anterior
   terminar) podem listar a mesma conta como pendente, mas só uma
   consegue inserir a linha `RUNNING`; a outra recebe
   `SYNC_ALREADY_RUNNING` imediatamente, antes de qualquer chamada à
   Marketing API (`startSync` é a primeira operação). Construir um lock
   próprio no endpoint seria complexidade redundante (`CLAUDE.md` §17).
5. **Autenticação do endpoint `POST /api/jobs/meta-marketing-sync` é um
   segredo estático (`META_MARKETING_SYNC_SECRET`), comparado com
   `timingSafeEqual`, não uma sessão de usuário.** Não existe usuário
   logado no contexto de um agendador externo — exigir sessão forçaria
   gravar uma credencial de usuário real no agendador, pior prática que
   um segredo dedicado de infraestrutura, de escopo único (só este
   endpoint). Variáveis de ambiente server-only, nunca expostas ao
   frontend nem logadas (`CLAUDE.md` §5) — ver `docs/SECURITY.md`.
6. **O endpoint varre TODAS as organizações (`listAllAdAccountsDueForSync`,
   admin client) em vez de receber `organizationId` como parâmetro da
   requisição.** Quem consegue chamar o endpoint já é confiável por
   definição (só quem tem o segredo o invoca) — um `organizationId` vindo
   da requisição seria um parâmetro não confiável sem função real
   (`CLAUDE.md` §4: nunca confiar `organization_id` do frontend/entrada
   externa quando o isolamento real já vem de outra fonte).
7. **Importação histórica: progresso acompanhado por polling da última
   linha de `sync_log` (colunas novas `chunks_total`/`chunks_completed`),
   não por um `syncLogId` devolvido antecipadamente pela Server Action.**
   A Server Action (`runHistoricalImportAction`) dispara a importação e
   retorna de imediato (evita timeout de requisição numa importação de
   até 37 meses em janelas de 90 dias); a UI então consulta
   periodicamente `getLatestSyncLogAction` para aquela conta — mais
   simples que inventar um canal de progresso dedicado (`CLAUDE.md` §17).
8. **Alertas persistidos em `meta_marketing_alerts`, com no máximo uma
   linha `ACTIVE` por `(organization_id, client_id, type, context_key)`
   (índice único parcial) e auto-resolução via RPC** (`record_meta_marketing_alerts`,
   `security definer`, escreve só por essa via — sem policy direta de
   INSERT/UPDATE para `authenticated`): a cada chamada, qualquer alerta
   `ACTIVE` existente cuja chave não está entre os avaliados na passada
   atual é marcado `RESOLVED` automaticamente (`<> ALL(v_keys)` —
   vacuamente verdadeiro quando `v_keys` é vazio, resolvendo tudo
   corretamente quando não há mais nenhum alerta). Sem isso, o mesmo
   alerta reapareceria em toda renderização da página sem histórico de
   quando foi de fato resolvido (`CLAUDE.md` §6 — histórico auditável).
9. **`create_budget_period` passou a validar que todas as contas de um
   mesmo período têm a MESMA `currency` (`QARVON_BUDGET_PERIOD_MIXED_CURRENCY`,
   nova em `lib/errors.ts`), em vez de gravar a verba numa moeda só da
   primeira conta encontrada.** Um período com contas em moedas
   diferentes somaria valores incompatíveis em todo cálculo de
   `computeBudgetSummary` sem aviso (`CLAUDE.md` §8 — nunca misturar
   regimes incompatíveis) — a função agora rejeita a combinação na
   criação, nunca aproxima silenciosamente.
10. **`runIncrementalSync`/`runHistoricalImport` usam `dateInTimezone`
   (fuso da própria organização, `organizations.timezone`) para decidir
   "qual é hoje"/"qual foi o último dia sincronizado", nunca
   `new Date().toISOString().slice(0,10)` (UTC implícito).** Calcular a
   data no fuso errado desalinha a janela de sincronização em relação ao
   dia que o usuário vê no dashboard, perto da virada do dia
   (`CLAUDE.md` §8 — evitar cálculo temporal incorreto/no frontend).
   `listAllAdAccountsDueForSync` resolve o fuso de cada organização por
   uma segunda consulta + `Map`, mesmo padrão do item 11 abaixo.

11. **Histórico de otimizações mostra o nome do responsável via uma
   segunda consulta + `Map` em memória (`profiles` por
   `responsible_profile_id`), não um embedded select do PostgREST
   (`.select("*, profiles(...)")`).** Mesmo padrão já usado por
   `listAllAdAccountsDueForSync` para o fuso da organização — não há
   precedente de embedded select neste código-base, e introduzir um
   exigiria regenerar tipos contra uma instância real para validar a
   forma do retorno (indisponível nesta sessão). RLS de `profiles`
   (`profiles_select_same_organization`) já garante que qualquer usuário
   autenticado só lê profiles da própria organização, tornando a segunda
   consulta segura sem filtro adicional.

12. **Abandonada a referência visual ao Linear; design system passa a usar
   identidade própria da Qarvon (grafite `#171717` + verde `#1FC2A9`/
   `#107C65`, Tailwind + shadcn/ui quando aplicável).** Pedido explícito
   do usuário após revisão visual da aplicação real no Supabase
   self-hosted — resultado anterior considerado insatisfatório. Tokens
   atualizados em `app/globals.css` e `docs/DESIGN_SYSTEM.md`.
13. **Modo escuro removido temporariamente (só modo claro nesta etapa),
   em vez de corrigido página a página.** A revisão encontrou
   componentes legados (`components/ui/*`, subnavs) com cor hardcoded
   (`neutral-*`, `bg-white`) ignorando os tokens globais, resultando em
   cards brancos/texto escuro sobre fundo escuro no modo escuro real.
   Corrigir isso com qualidade em todas as páginas no mesmo passo que o
   redesign completo ampliaria demais o escopo desta etapa
   (`CLAUDE.md` §3/§17). `ThemeToggle` e o script de inicialização de
   tema foram removidos; os tokens de cor escura foram descartados do
   CSS. Reintroduzir dark mode é trabalho futuro explícito, não um bug
   silenciosamente resolvido.
14. **Ícones da sidebar passam a ser `lucide-react` (nova dependência),
   substituindo a inicial do rótulo como "ícone".** Pedido explícito do
   usuário; não há alternativa madura já presente no projeto
   (`CLAUDE.md` §13 — biblioteca pequena e de uso amplo no ecossistema
   shadcn/ui, não um template inteiro).
15. **Fase 3 (produção) reaproveita `@dnd-kit` já usado no CRM** (mesmo
   padrão de board/coluna/card otimista com rollback de
   `lib/pipeline/board-helpers.ts`) — Kibo UI, Plane e FullCalendar foram
   avaliados e descartados para esta entrega: não há calendário editorial
   ainda (só Kanban+tarefas foi pedido), e um Kanban novo com `@dnd-kit`
   reaproveitando o padrão já testado do CRM é menos código do que
   integrar uma biblioteca externa de board (CLAUDE.md §13/§17).
16. **Etapas de produção (`production_stages`) são globais por
   organização, não por cliente**, apesar do spec dizer "cada cliente tem
   seu próprio Kanban" — interpretado como "o board filtra tarefas por
   cliente", não "cada cliente tem sua própria lista de etapas"; evita
   duplicar a mesma configuração de fluxo para cada cliente sem pedido
   explícito. CRUD de etapas (reordenar/renomear) não foi construído
   nesta entrega — só o board + tarefas foi pedido; etapas seedadas via
   migration, editáveis por SQL direto por ora.
17. **Recorrência (`production_tasks.recurrence_type`) gera a próxima
   ocorrência automaticamente ao mover a tarefa para a etapa de maior
   `position` ativa** (dentro de `_move_production_task_to_stage_core`),
   com `capture_date`/`production_deadline`/`publish_date` deslocadas pelo
   intervalo da recorrência. O spec (`docs/specs/04-production.md §4`)
   lista os tipos de tarefa recorrente mas não especifica o gatilho exato
   — "mover para a última etapa" foi a leitura mais direta de "fluxo...
   Agendado → Publicado" como conclusão. A nova tarefa aponta
   `recurrence_source_task_id` sempre para a raiz da série (nunca a
   ocorrência anterior), permitindo listar a série inteira com um filtro.
18. **Edição completa da tarefa (todos os campos) e CRUD de etapas do
   Kanban de produção ficam para uma entrega futura** — esta sessão
   entregou criação, board com drag-and-drop, comentários e recorrência;
   edição de campos depois de criada e configuração de etapas não foram
   pedidas explicitamente agora (CLAUDE.md §3, uma feature por vez).
   **Superado**: o usuário pediu explicitamente os dois itens na etapa
   seguinte — ver #19-21.
19. **CRUD de etapas de produção reaproveita o padrão de
   `pipeline_stage_management_functions.sql`** (RPCs
   `create/update/reorder/delete_production_stage`, SECURITY DEFINER,
   mesma validação de "nunca ficar sem nenhuma etapa ativa"), simplificado
   por não existir aqui o conceito de `stage_type`/etapas estruturais
   (Lead Novo/Ganho/Perdido) — qualquer etapa de produção pode ser
   renomeada, desativada, reordenada ou excluída. Exclusão com tarefas
   associadas exige etapa de destino (migra + grava histórico, nunca
   apaga tarefa), mesmo racional de `delete_pipeline_stage`.
20. **"Exclusão" de tarefa de produção é soft delete (`archived_at`)**,
   nunca `DELETE` — `production_task_comments` e
   `production_task_stage_history` referenciam a tarefa por FK composta,
   então um `DELETE` real quebraria a auditoria de histórico (CLAUDE.md
   §6, mesmo padrão de clients/leads, que também nunca são apagados de
   verdade).
21. **Calendário editorial e agenda de gravações são duas telas sobre a
   mesma `production_tasks`, usando campos de data diferentes** —
   `/producao/calendario` lê/escreve `publish_date` (quando o conteúdo
   vai ao ar) e `/producao/gravacoes` lê `capture_date` (quando grava),
   evitando que a mesma grade precise mostrar duas datas conflitantes
   por card. `@dnd-kit` (já dependência, já usado no Kanban) resolve o
   "arrastar para outro dia" do calendário com `useDraggable`/
   `useDroppable` simples — FullCalendar, Kibo UI e Plane foram
   reavaliados para esta entrega e descartados pelo mesmo motivo de #15:
   nenhum está instalado, todos trariam um sistema visual próprio a
   reconciliar com os tokens Qarvon, e uma grade mensal com um valor por
   dia é simples o bastante para não justificar a dependência nova
   (CLAUDE.md §13/§17).
22. **`production_stages_organization_id_position_key` precisa ser
   `deferrable initially deferred`** (migration `20261205120000`) — sem
   isto, `reorder_production_stages` (que atualiza a posição das etapas
   uma de cada vez dentro da mesma transação) viola a unicidade
   não-deferrable no meio da troca, mesmo quando o resultado final é
   válido. Bug real encontrado na validação ao vivo (toda reordenação
   falhava); `pipeline_stages` já usava o padrão correto
   (`20260904001100`), só não foi replicado para produção. Nova
   migration em vez de editar `20261205090000` (já aplicada).
23. **Componentes client de produção que guardam dados do servidor em
   `useState(prop)` precisam resincronizar esse estado quando o prop
   muda** (`ProductionBoardClient`, `ProductionStageSettingsClient`) —
   bug real encontrado na validação ao vivo: criar uma tarefa ou uma
   etapa não aparecia na tela até um reload completo, porque
   `router.refresh()` busca dados novos no servidor mas não remonta o
   componente client já existente, então `useState(initialProp)` (que
   só roda na primeira renderização) ignora o prop novo. Corrigido com
   o padrão oficial do React "ajustar estado durante o render" (comparar
   o prop novo com uma cópia guardada em outro `useState` e chamar
   `setState` condicionalmente no corpo do componente), não com
   `useEffect` — que violaria o lint `react-hooks/set-state-in-effect`
   e ainda causaria um re-render extra.

## Fase 4 — Comercial e CRM

24. **Eventos de formulário em progresso/desqualificados não criam um
   lead completo** — `lead_form_events` é uma tabela própria, separada de
   `leads`/`lead_submissions` (cujo `lead_id` é `NOT NULL`, exige um lead
   já existente). Só uma submissão qualificada e concluída se torna lead
   de verdade no CRM — motivo de privacidade explícito no briefing e no
   `N8N_WEBHOOK_SPEC.md` do repo do formulário (não expor motivo de
   desqualificação como se fosse dado comercial de um lead).
25. **`event_type` no corpo de `POST /api/integrations/leads`, não um
   segundo endpoint** — `docs/specs/05-crm.md` exige reaproveitar o
   endpoint de leads existente. Eventos de funil (progress/disqualified/
   calendar_redirect) desviam para `record_lead_form_event` dentro do
   mesmo handler; ausência de `event_type` (contrato atual da LP) segue o
   fluxo de sempre, sem quebra de compatibilidade.
26. **`close_lead_won` ganhou parâmetros novos via `drop function` +
   `create or replace`, não edição da migration já aplicada** — a
   assinatura nova (`p_client_id`, `p_service_type_ids`) tem mais
   parâmetros; sem o `drop` explícito da assinatura antiga, as duas
   coexistiriam como overloads e o PostgREST ficaria ambíguo sobre qual
   chamar. Dedupe de cliente na conversão WON é automático só quando o
   match (mesmo WhatsApp ou mesmo nome comercial) é inequívoco — ambíguo
   ou nenhum sempre cria cliente novo, nunca escolhe às cegas; a UI pode
   sempre informar `p_client_id` explicitamente.
27. **Reativação de lead (LOST→OPEN) é uma RPC própria
   (`reactivate_lead`), não o `move_lead_to_stage` genérico** — mover um
   lead perdido de volta para um estágio aberto precisa limpar
   `lost_reason_id`/`lost_note`, o que o move genérico nunca fazia. A UI
   não ganhou botão novo: o Kanban já detecta a transição LOST→OPEN (via
   drag ou pelo select "Mover para...") e chama a RPC certa por baixo.

## Fase 5 — Agenda

28. **Geração automática do link de agendamento após qualificação
   (substitui a decisão anterior de ação manual exclusiva)** — a Etapa
   inicial da Fase 5 registrou deliberadamente "ação humana explícita
   pós-qualificação, não geração automática por lead criado"
   (`app/(app)/crm/scheduling-link-button.tsx`). Instrução explícita do
   usuário pediu o contrário: gerar o link automaticamente assim que o
   lead qualificado chega ao ERP, mantendo o botão manual como
   alternativa (nunca removido). Implementado via
   `lib/events/dispatch.ts` (hook já existente, "lead.created" com
   `isNewLead=true` — nunca em replay de submissão duplicada, que não
   cria lead novo). A RPC original (`create_public_booking_link`) exige
   `auth.uid()` (sessão de usuário autenticado do CRM) — o webhook de
   intake não tem sessão alguma, só token de integração — por isso uma
   RPC irmã (`create_public_booking_link_system`, migration
   `20261206130000`) foi criada para esse contexto: mesma tabela, mesma
   regra de negócio, mas resolve `organization_id` direto do lead (nunca
   de parâmetro do chamador) em vez de `auth.uid()`, e é concedida só a
   `service_role` (nunca a `anon`/`authenticated`). Envio do e-mail com o
   link reaproveita `lib/scheduling/email.ts` (mesmo comportamento:
   sem `RESEND_API_KEY`/`SCHEDULING_EMAIL_FROM`, só loga, nunca quebra o
   fluxo de criação do lead).


## Fase 6 — Contratos

29. **Modelo de contrato = cláusulas com placeholder, não texto livre
   nem um construtor de cláusulas genérico** — `contract_templates` +
   `contract_template_sections` guardam a redação jurídica real (já em
   uso pela Qarvon, extraída dos 3 contratos de referência) com
   `{{campo}}` no lugar de todo dado que varia por contrato. Alternativa
   descartada: um "clause builder" configurável (cláusulas montadas por
   regras) — over-engineering para 3 modelos conhecidos e um time de 3
   pessoas (CLAUDE.md §17).
30. **`contracts.billing_type` reaproveita o enum `client_service_billing_type`**
   (ONE_TIME/RECURRING) em vez de um enum próprio — mesmo conceito de
   negócio de `client_services`, evita duplicar regra (CLAUDE.md §9).
31. **`@react-pdf/renderer` como biblioteca de geração de PDF** (nova
   dependência) — escolhida sobre uma solução baseada em headless
   browser (ex.: Puppeteer) por ser pura JS, sem binário de Chromium para
   manter no Supabase self-hosted, e por o documento ser texto
   estruturado (cláusulas), não um layout visual complexo que
   justificasse um motor de renderização de página completo.
32. **"Valor por extenso" não implementado** — os contratos de
   referência escrevem o valor em texto e em número
   ("mil e quinhentos reais (R$ 1.500,00)"); converter número para texto
   por extenso em PT-BR corretamente (plural, feminino/masculino,
   centavos) é um problema não trivial e não foi pedido explicitamente.
   `lib/contracts/render.ts` usa o mesmo valor formatado nas duas
   posições do placeholder como simplificação deliberada — revisitar se
   o usuário pedir o texto por extenso de fato.
33. **Autentique (assinatura eletrônica) fica fora do Qarvon OS por
   instrução explícita** — `contracts.signed_file_url`/`signed_at`
   existem só como referência manual ao arquivo assinado externamente;
   nenhuma integração com a API do Autentique foi implementada ou é
   esperada nesta fase.

34. **Modelo de contrato é mutável e versionado por snapshot, nunca
   congelado** — editar `contract_template_sections` nunca precisa de
   "lock" porque `contract_versions` (minuta de um contrato específico)
   já é um snapshot tirado no momento da geração, independente do
   modelo; `contract_template_versions` existe só para auditoria de
   quem mudou o quê no modelo em si, não para proteger contratos
   existentes (que já estão protegidos pelo design anterior).
35. **Renovação contratual é sempre um novo registro em `contracts`**
   (`renewed_from_contract_id`), nunca uma edição do contrato vigente —
   mesmo raciocínio de nunca alterar histórico comercial/financeiro já
   fechado (CLAUDE.md §6). O usuário decide quando ativar a renovação;
   o contrato original permanece ACTIVE até ser explicitamente encerrado.
36. **Alertas de vencimento/renovação são calculados na consulta, não
   por job agendado** — não há cron/worker configurado no Qarvon OS
   ainda (Resend também pendente), então um alerta "ao abrir a página"
   é a opção correta agora; revisitar se um canal de notificação
   assíncrona (e-mail/WhatsApp) for implementado.

## Fase 7 — Financeiro

37. **`financial_categories.dre_group` implementa a estrutura da DRE
   diretamente no cadastro de categoria** (GROSS_REVENUE/DEDUCTION para
   receita, DIRECT_COST/OPERATING_EXPENSE para despesa) — evita
   inventar uma segunda classificação paralela; a mesma categoria usada
   em `receivables`/`payables` já informa a DRE (`docs/PRODUCT.md`
   §19, "estrutura configurável por categorias financeiras").
38. **Status "OVERDUE" do spec original (`docs/PRODUCT.md` §16/§17)
   não é armazenado** — vira um cálculo na consulta (`due_date` no
   passado + status ainda `PENDING`/`PARTIALLY_PAID`). Um enum
   exclusivo não consegue expressar "parcialmente pago E vencido" ao
   mesmo tempo, e não há job/cron para fazer essa transição ainda.
   `PARTIALLY_PAID` foi adicionado ao enum (além de PENDING/PAID/
   CANCELLED do spec original) por pedido explícito do usuário
   (pagamentos parciais, Fase 7 item 7).
39. **Geração de contas a partir de contrato/recorrência é por ação
   manual do usuário ("Gerar contas do mês"), não por cron** — mesma
   razão de `docs/DECISIONS.md` #36 (sem worker/cron configurado);
   idempotência garantida por índice único parcial + upsert com
   `ignoreDuplicates`, não por verificação em duas etapas (evita corrida
   entre checar e inserir).
40. **MRR é a soma simples de `contracts.monthly_value` ativos** —
   `docs/METRICS.md` §32 autoriza essa simplificação enquanto os
   contratos forem simples (um valor mensal fixo); Churn MRR, Net New
   MRR, CAC e LTV (§33-36) ficam explicitamente não implementados até
   haver histórico contratual e metodologia aprovada suficientes.
41. **Rentabilidade por cliente não rateia custo indireto** — só soma
   `payables` com `client_id` preenchido; custos de estrutura (sem
   cliente) ficam de fora do cálculo por cliente, visíveis separadamente
   na DRE agregada. Ratear sem um critério definido seria estimar com
   dado incompleto (`docs/specs/08-finance.md`, CLAUDE.md §7). Renomeado
   para "margem de contribuição" (não "rentabilidade"/"resultado") por
   instrução explícita do usuário na validação ao vivo de 2026-12-05,
   para nunca ser confundido com lucro líquido.
42. **Índice único parcial não funciona com `.upsert({ onConflict })`
   do PostgREST** — descoberto na validação ao vivo de 2026-12-05:
   `receivables_contract_competence_key` e
   `payables_recurring_template_competence_key` eram índices parciais
   (`where contract_id is not null` / `where recurring_expense_template_id
   is not null`), e o Postgres rejeita `ON CONFLICT (colunas)` quando o
   índice-alvo tem predicado parcial que o upsert não reproduz (erro
   42P10). Corrigido trocando por índices únicos "cheios" nas mesmas
   colunas — um índice único comum já trata cada `NULL` como distinto,
   então o mesmo efeito de deduplicação (nunca duplicar a mesma
   competência do mesmo contrato/despesa recorrente) é preservado sem
   quebrar o upsert. **Regra geral para este projeto**: nunca usar
   índice único *parcial* como alvo de `.upsert({ onConflict })` — se a
   idempotência depende de uma coluna opcional, usar índice único
   "cheio" (aproveitando a semântica de NULL do Postgres) em vez de
   `where coluna is not null`.
43. **Pendente de decisão — categoria financeira da receita contratual
   automática**: `generateReceivablesFromActiveContracts` (a mensalidade
   gerada por "Gerar contas do mês" a partir de um contrato ACTIVE) não
   define `financial_categories` na linha criada, diferente da despesa
   recorrente (que herda a categoria do `recurring_expense_templates`).
   Como a DRE exclui propositalmente lançamento sem categoria (não
   aproxima — CLAUDE.md §7), a receita contratual real nunca aparece na
   Receita Bruta da DRE até isso ser resolvido. Não implementado nesta
   sessão por exigir uma decisão de arquitetura/negócio ainda não
   definida: de onde vem essa categoria? Opções em aberto — (a) um novo
   campo `contracts.revenue_category_id` (exige o usuário escolher a
   categoria ao criar/editar o contrato); (b) uma categoria "padrão"
   marcada na organização (`financial_categories.is_default`); (c)
   inferir pelo serviço contratado. Aguardando decisão do usuário antes
   de implementar (CLAUDE.md §1).
44. **Decisão #43 resolvida pelo usuário em 2026-12-05 — classificação
   financeira por serviço, com rateio interno por categoria**: a
   categoria financeira padrão é definida no cadastro do serviço
   (`service_types.default_financial_category_id`, nunca inferida pelo
   nome), com possibilidade de substituição por contrato
   (`contract_services.financial_category_id`). Quando um contrato tem
   múltiplos serviços, o valor da mensalidade/contrato é internamente
   rateado por serviço (`contract_services.allocated_amount`) sem gerar
   cobranças adicionais ao cliente — a classificação por categoria vive
   em `receivable_category_splits` (uma linha por serviço/categoria por
   conta a receber gerada), nunca em múltiplos `receivables`. A soma dos
   splits tem de bater exatamente com o valor da obrigação financeira
   (validado em `saveContractServiceAllocations` e na geração). Os
   splits são escritos uma única vez, no momento da geração da conta a
   receber (`writeReceivableCategorySplits`, chamado por
   `generateReceivablesFromActiveContracts`), e são imutáveis depois —
   sem policy de update/delete em `receivable_category_splits` — então
   mudar a categoria padrão de um serviço ou o rateio de um contrato
   nunca altera retroativamente a DRE já gerada (CLAUDE.md §6).
   **Pendente**: "Receita contratada futura" (indicador pedido no
   dashboard gerencial, Fase 8) não tem metodologia definida em
   `docs/METRICS.md` — não implementado para não aproximar
   silenciosamente (CLAUDE.md §7); aguardando o usuário definir se é
   MRR projetado pelos meses restantes de cada contrato ACTIVE, soma de
   `contracts.total_value` de contratos ONE_TIME ainda não faturados, ou
   outra definição. Contrato
   sem rateio salvo, ou com rateio que não cobre o valor total da conta,
   gera um split pendente (`category_id = null`) em vez de assumir uma
   categoria — `getDre()` (`lib/finance/metrics.ts`) soma esses valores
   em `pendingClassificationRevenue`, exposto explicitamente na UI do
   Financeiro, nunca omitido silenciosamente da Receita Bruta
   (CLAUDE.md §7). Categorias iniciais de receita criadas via migration
   idempotente (`20261207120000_financial_category_classification.sql`):
   Gestão de tráfego pago, Social media, Produção audiovisual, Design,
   Desenvolvimento e tecnologia, Consultoria, Outros serviços — todas
   administráveis pela tela de categorias já existente. Tela nova em
   `/configuracoes/servicos` para vincular a categoria padrão a cada
   serviço.
45. **Migrations corretivas `20261205140000`/`20261205150000`
   renomeadas para `20261207110000`/`20261207110100`** — tinham
   timestamp anterior às migrations de criação das tabelas que
   corrigem, o que quebraria uma instalação limpa (ordem de execução
   por timestamp). Como nenhuma das duas havia sido aplicada ainda
   (confirmado antes do rename), renomear o arquivo é seguro e não
   conflita com a regra de nunca editar migration já aplicada
   (CLAUDE.md §4) — não há histórico de banco a preservar. Nenhuma
   outra migration foi alterada.

## Fase 8 — Dashboard gerencial e Central do cliente

46. **"Acompanhamento atrasado" é um fato (data), não um health score**
   — `computeFollowUpStatus` (`lib/clients/alignments.ts`) só compara a
   data da última reunião de alinhamento registrada com a frequência
   configurada pelo usuário (`clients.follow_up_frequency_days`); sem
   frequência configurada, nunca há alerta. Deliberadamente não
   implementado: nenhuma pontuação combinando múltiplos sinais (uso,
   pagamento, sentimento) nem previsão de churn por IA — instrução
   explícita do usuário ("não implemente pontuações arbitrárias de
   saúde do cliente nem previsões de cancelamento por IA").
47. **Abas "Produção" e "Tráfego pago" na Central do cliente aparecem
   condicionadas a dado real já ligado ao cliente** (existir ao menos
   uma `production_tasks`/`ad_accounts` para aquele `client_id`), não a
   inferência pelo nome do serviço contratado em `client_services` —
   mesmo princípio de não inferir usado na classificação financeira
   (`docs/DECISIONS.md` #44), aplicado aqui à visibilidade de módulos.

## Metodologia e correção — salvamento da Meta Marketing API (2026-12-05)

48. **Metodologia de desenvolvimento e validação tornada permanente**
   (CLAUDE.md §0, `AGENTS.md` novo) — ambiente oficial de validação
   funcional passa a ser exclusivamente a aplicação hospedada na VPS
   pelo EasyPanel, conectada ao Supabase self-hosted; o agente nunca lê
   `.env.local`, nunca solicita credenciais reais para ambiente local e
   nunca tenta acessar a VPS/banco de produção diretamente. Migrations e
   configuração de credenciais passam a ser sempre responsabilidade
   manual do proprietário.
49. **Causa raiz investigada do erro "Não foi possível completar a
   operação" ao salvar a Meta Marketing API**: a Server Action
   (`upsertMetaMarketingSettingsAction`) mapeava qualquer erro não
   reconhecido de `mapQarvonError` para `DATABASE_ERROR`, que cai no
   `default` de `friendlyMessage` (mensagem genérica) — e,
   criticamente, **nenhum `console.error` era emitido nesse caminho**
   (`upsertMetaMarketingIntegrationSettings` só chamava
   `mapQarvonError`, nunca `logSupabaseError`), então a causa real nunca
   chegava aos logs do servidor. Duas causas estruturais identificadas
   por evidência de código (não presumidas):
   - **Confirmado pelo proprietário em 2026-12-05, rodando
     `scripts/diagnostics/meta-marketing-check.sql` na VPS**: as RPCs
     `upsert_meta_marketing_integration`/`get_meta_marketing_access_token`
     usavam `set search_path = ''` (deliberado, evita search_path
     hijacking) e chamavam `public.pgp_sym_encrypt`/`public.pgp_sym_decrypt`
     explicitamente qualificados para `public` — mas nesta instância
     Supabase self-hosted `pgcrypto` está instalado no schema
     `extensions` (confirmado: consultas 3 e 4 do script retornaram
     `extensions`, nunca `public`), então `create extension if not
     exists pgcrypto` (migration `20260903120000`) foi no-op e nenhum
     wrapper existe em `public` — a chamada falha com SQLSTATE `42883`
     ("function public.pgp_sym_encrypt(text, text) does not exist"),
     mascarado pela mensagem genérica. Corrigido pela migration
     `20261207140000_fix_meta_marketing_pgcrypto_search_path.sql`, que
     recria as três RPCs **mantendo `search_path = ''`** e só troca a
     qualificação de `public.pgp_sym_encrypt`/`public.pgp_sym_decrypt`
     para `extensions.pgp_sym_encrypt`/`extensions.pgp_sym_decrypt` —
     nenhuma outra linha muda (mesmas assinaturas, validações de
     organização/ADMIN e permissões de execução; nenhum token
     armazenado é tocado). Validado localmente (Postgres 17 isolado,
     nunca contra produção): schema fixture replicando `pgcrypto` em
     `extensions`, migration aplicada duas vezes (idempotente) e um
     ciclo completo upsert → `extensions.pgp_sym_encrypt` →
     `get_meta_marketing_access_token` → `extensions.pgp_sym_decrypt`
     retornando o valor original.
   - **Causa do erro de sintaxe `syntax error at or near "perform",
     LINE 1` ao tentar aplicar a primeira versão da migration**: não é
     um defeito do arquivo SQL (dollar-quoting `$$...$$` balanceado,
     reproduzido e validado localmente byte a byte). O erro é consistente
     com apenas a linha `perform public.raise_qarvon_error(...)` — de
     dentro do corpo de uma função — ter sido enviada isoladamente ao
     Postgres, não o script inteiro; reproduzido localmente enviando só
     essa linha (`echo "perform ...;" | psql`), que produz exatamente o
     mesmo erro. Causa provável: o SQL Editor usado interpretou os
     limites de "instrução atual" por posição do cursor/próximo `;`,
     sem reconhecer o bloco `$$...$$` como uma única string. Nenhuma
     função foi alterada por essa tentativa — um erro de sintaxe é
     rejeitado na análise, antes de qualquer efeito; confirmável com a
     consulta 9 do script de diagnóstico (atualizado), que mostra se o
     corpo atual das funções já referencia `extensions.pgp_sym_*` ou
     ainda `public.pgp_sym_*`.
   - **Limite de tamanho do token (`accessToken.max(512)`)**: tokens de
     usuário de sistema da Meta podem exceder 512 caracteres; o Zod
     rejeitava silenciosamente (erro de validação, não de banco) antes
     mesmo de chamar a RPC. Ampliado para 512 → 2048 caracteres em
     `lib/meta-marketing/schemas.ts`, com mensagem de erro explícita em
     vez de falha genérica.
   - **Versão `v27.0`**: não há constraint de banco nem enum restringindo
     `api_version` (confirmado em `meta_marketing_integrations` — só
     `not null default 'v24.0'`); o Zod só valida o formato `vNN.N` via
     regex, que `v27.0` satisfaz. A versão é usada tanto no salvamento
     (persistida como está) quanto nas chamadas HTTP subsequentes
     (`MetaMarketingClient`, via `integration.api_version` lido de volta
     da tabela) — não há descoberta de contas que ignore a versão salva.
     Não identificada como causa do erro de salvamento.
50. **Observabilidade nova e isolada em `lib/meta-marketing/observability.ts`**
   — `classifyMetaMarketingDbError` traduz `{code, message}` do
   Postgres/PostgREST em uma categoria segura (`validation`,
   `configuration`, `authorization`, `encryption`, `persistence`,
   `meta_api`) e uma mensagem amigável nova (`CONFIGURATION_ERROR`,
   `ENCRYPTION_ERROR` adicionados a `AppErrorCode`); `logMetaMarketingFailure`
   loga etapa, operação, RPC, categoria, código Postgres, presença de
   variáveis de ambiente (nunca o valor) e um `correlationId` (UUID curto)
   via `console.error`; `sanitizeLogMessage` redige padrões de token/
   Bearer/JWT antes de qualquer log, como defesa em profundidade mesmo
   quando a mensagem de erro do Postgres não deveria conter segredos. A
   UI (`upsertMetaMarketingSettingsAction`) agora mostra uma mensagem
   diferenciada por categoria e anexa `(ref: <correlationId>)` para o
   proprietário cruzar com o log do servidor sem expor detalhes internos
   do banco — nunca o token, a chave de criptografia ou o SQL cru.

## Finalização da V1 — Etapa 1: Central de configurações (2026-12-05)

51. **`organizations.name` reaproveitado como nome fantasia** — não criamos
   um `trade_name` duplicado; `name` já é o único campo exibido na
   sidebar (`app/(app)/layout.tsx`). Campos novos (`legal_name`, `tax_id`,
   `address`, `phone`, `email`, `logo_url`) são todos opcionais, cadastro
   livre (mesmo padrão de `clients`, sem validação de formato de CNPJ/
   telefone). `logo_url` é só um campo editável por ora — nenhum
   documento gerado o usa ainda (evita abstração especulativa, CLAUDE.md
   §3; registrado como pendência para quando o PDF de contrato ganhar
   identidade visual).
52. **Edição restrita por RPC `update_organization_settings` (SECURITY
   DEFINER, `search_path = ''`, valida ADMIN internamente)** — mesmo
   padrão de `upsert_meta_marketing_integration`; nenhuma policy de
   UPDATE existe em `organizations`, então a RPC é o único caminho de
   escrita. Validado localmente (Postgres 17 isolado, nunca produção):
   ADMIN consegue salvar, SALES é rejeitado com `QARVON_NO_ACCESS`.
53. **Dados da CONTRATADA nos contratos passam a vir da organização,
   sem tocar templates/contratos já existentes** — `lib/contracts/
   render.ts` ganhou `contratada_razao_social`/`contratada_cnpj`
   (parâmetro `organization` opcional em `buildPlaceholders`/
   `renderContractSections`, compatível com chamadas antigas). Os
   modelos seed (`20261206150300_create_contract_templates.sql`) têm
   "JOBS EMPREENDIMENTOS" fixo no texto da cláusula (não um
   placeholder) — propositalmente **não alterado** aqui (seria editar
   dado histórico de uma migration já aplicada); um modelo editado para
   usar os novos placeholders passa a refletir Configurações →
   Organização. Nenhum contrato já gerado é afetado (render é sempre
   feito na hora, nunca retroativo).
54. **Subnav de Configurações reorganizado, sem criar páginas vazias**
   — adicionada a aba "Organização" (nova) e corrigida a aba "Agenda"
   que existia (`/configuracoes/agenda`, com `GoogleConnectionCard` e
   `AvailabilityRulesForm` funcionais) mas não tinha link nenhum na
   navegação (nem na sidebar, nem no subnav) — rota órfã, só acessível
   digitando a URL. "Pipeline" renomeado para "Comercial" no label (não
   na rota) por ser mais claro para o usuário final. Equipe e
   permissões, Contratos, Financeiro, Automações e Segurança **não**
   ganharam aba própria nesta etapa — não existe ainda uma tela de
   configuração dedicada para elas (continuam acessíveis pelas áreas
   `/contratos`, `/financeiro` etc.); criar uma aba vazia apontando para
   nada seria o tipo de complexidade especulativa que CLAUDE.md §3/§17
   pede para evitar. `/configuracoes` (redirect raiz) passa a apontar
   para `/configuracoes/organizacao` em vez de `/configuracoes/pipeline`.

55. **Gestão de equipe sem matriz de permissões granular** — apenas dois
   papéis (`ADMIN`/`SALES`, enum já existente) continuam valendo para os
   três usuários operacionais iniciais (tráfego pago/comercial,
   planejamento/roteiros, captação/produção audiovisual) — todos veem
   todos os módulos operacionais, conforme pedido explícito do
   proprietário ("não crie uma matriz excessivamente granular de
   permissões"). Nenhuma dimensão de permissão nova foi criada
   (CLAUDE.md §3/§17 — sem abstração especulativa). Convite usa
   `admin.auth.admin.generateLink({type: "invite"})` em vez de
   `inviteUserByEmail` especificamente para não depender de SMTP
   configurado no GoTrue self-hosted — o link de ação é mostrado uma vez
   na UI para o ADMIN copiar e enviar manualmente (nenhum provedor de
   e-mail obrigatório para convidar alguém).
56. **Proteção do último ADMIN é feita na RPC, não no frontend** —
   `admin_update_team_member` conta ADMINs ativos da organização
   excluindo o próprio registro sendo editado; se chegar a zero ao
   rebaixar ou desativar, levanta `QARVON_LAST_ADMIN_PROTECTED` antes de
   qualquer escrita. Frontend nunca é a única barreira (CLAUDE.md §5).
   `inviteTeamMember` também rejeita no TypeScript, antes do efeito
   colateral (geração do link de convite), se o chamador não for ADMIN —
   checagem redundante à da RPC subjacente, não substituta dela.
57. **Central de integrações só reporta estado sustentado por dado
   real** — nenhuma integração nova foi construída; a página agrega
   leituras já existentes (`getMetaMarketingIntegrationSettings`,
   `getMetaIntegrationSettings`, `sync_log`, `conversion_events`,
   `google_calendar_connections`, `integration_credentials`,
   `lead_submissions`, presença de variáveis de ambiente do Resend).
   Dois cuidados específicos evitaram relatar estado inventado: (1) a
   leitura de `integration_credentials` usa o client admin porque essa
   tabela tem RLS habilitado mas nenhuma policy de `SELECT` para
   `authenticated` — usar o client de sessão normal silenciosamente
   devolveria vazio e reportaria "não configurada" mesmo com uma
   credencial real cadastrada; (2) nenhum `slug` fixo é assumido para
   essa tabela (`supabase/BOOTSTRAP.md` mostra que o slug é escolhido
   livremente em cada provisionamento, ex. `'lp-qarvon'`) — a consulta
   considera qualquer credencial da organização, nunca filtra por um
   valor adivinhado. Resend nunca é reportado como "testado" (não existe
   tabela de log de envios) — só como "credencial configurada" via
   presença de env var.
58. **Diagnóstico operacional reaproveita `sync_log` existente, sem
   infraestrutura de observabilidade nova** — `/configuracoes/diagnostico`
   mostra versão da aplicação (`package.json`), conectividade com o
   banco (erro na própria query conta como "falha") e as últimas 10
   linhas de `sync_log`. Identificadores de correlação de falhas da Meta
   Marketing API (`lib/meta-marketing/observability.ts`) permanecem só
   no console do servidor/EasyPanel — duplicá-los numa tabela criaria
   uma segunda fonte de verdade de logs, o tipo de complexidade que
   CLAUDE.md §17 pede para evitar sem necessidade comprovada.
59. **Seletor de período de importação histórica da Meta Marketing
   exposto na UI sem mudança de backend** — `runHistoricalImport` já
   aceitava `options.months` (padrão 12, limitado por
   `INSIGHTS_RETENTION_DAYS`); só foi adicionado um `<Select>` em
   `ad-accounts-panel.tsx` com as opções pedidas pelo proprietário
   (30/90/180/365 dias), sem tocar `lib/meta-marketing/sync.ts`.
60. **Log de e-mail de agendamento nunca inclui o corpo da mensagem** —
   `lib/scheduling/email.ts` registrava `bodyText` completo (que contém
   o link de cancelamento/reagendamento com o token de ação em texto
   puro — um bearer token que cancela/reagenda o compromisso de outra
   pessoa) sempre que o Resend não estava configurado ou retornava erro.
   Corrigido para nunca logar `bodyText` nem o endereço completo do
   destinatário — apenas presença do destinatário, assunto e, em caso de
   erro do provedor, o status HTTP (CLAUDE.md §5 — nunca registrar
   segredo/token em log).
61. **Geração de contas a receber/pagar automatizada entre
   organizações, sem duplicar a regra de negócio** —
   `generateReceivablesFromActiveContracts`/`generatePayablesFromRecurringExpenses`
   (`lib/finance/mutations.ts`) dependiam de `getTenantContext()`
   (sessão), incompatível com um job sem usuário logado. Em vez de
   escrever uma segunda implementação, cada função foi dividida em um
   núcleo parametrizado por `organizationId` + client (reaproveitado
   tanto pela action manual, com o client de sessão/RLS, quanto pelo
   novo job periódico `POST /api/jobs/financial-generation`, com o
   client admin — mesmo padrão de `listAllAdAccountsDueForSync` em
   `lib/meta-marketing/sync.ts`). Idempotência já existente (upsert +
   índice único por competência) não foi alterada — só passou a ser
   também exercitada entre organizações. Cada organização é isolada em
   seu próprio try/catch, mesmo racional de isolamento de falha do job
   de sincronização Meta.
62. **"Geração de tarefas recorrentes" e "lembretes de reunião" não
   automatizados nesta etapa — questão de negócio indefinida, não
   esquecimento.** O briefing da Etapa 3 pedia para completar a
   automação de rotinas *já existentes*. Revisão do código não encontrou
   nenhuma rotina manual equivalente a "tarefa recorrente de produção"
   (schema de `production_tasks` não tem conceito de recorrência — a
   única recorrência modelada no banco é financeira,
   `client_services.billing_type = RECURRING`) nem a "lembrete de
   reunião" (nenhum envio de e-mail/notificação de lembrete existe hoje,
   só o e-mail síncrono de confirmação/cancelamento/reagendamento via
   Resend). Implementar qualquer uma das duas exigiria definir um
   requisito novo (periodicidade de tarefa de produção? canal e
   antecedência do lembrete?) — inventar essa regra sem definição do
   proprietário violaria CLAUDE.md §1. Registrado aqui como decisão
   pendente de escopo, não como pendência técnica.

63. **Resend opcional na V1 — decisão explícita do proprietário.** O
   provedor não é contratado. A integração já era tecnicamente opcional
   (nenhum fluxo falhava sem ela), mas três ajustes tornaram isso
   explícito e removeram a dependência residual de notificação por
   e-mail: (1) convite de usuário (`lib/team/mutations.ts`) já usava
   `generateLink`, nunca SMTP — confirmado e documentado, nenhuma
   mudança de código necessária; (2) convidados de reunião (lead com
   e-mail) agora recebem a notificação nativa do Google Calendar
   (`sendUpdates=all`, `lib/google/calendar.ts`) em vez de depender de
   e-mail próprio; (3) links de cancelamento/reagendamento já eram
   acessíveis diretamente pela URL, independente do Resend — confirmado,
   não alterado. Lembretes personalizados de reunião por e-mail ficam
   fora da V1 (decisão explícita do proprietário, não implementados).
   Nenhum outro provedor de e-mail foi implementado.
64. **Geração automática de tarefas recorrentes de produção —
   decisões de negócio tomadas na ausência de definição explícita,
   documentadas para revisão.** A estrutura (`recurrence_type`,
   `recurrence_source_task_id`) já existia desde a Fase 3, mas nunca
   gerava nada — só rotulava a tarefa na UI. Decisões tomadas para
   implementar a geração (`lib/production/recurrence.ts`):
   - **Data de referência da série** = `coalesce(publish_date,
     capture_date, production_deadline)` (nova coluna gerada
     `recurrence_anchor_date`, migration `20261209100000`) — publicação
     tem prioridade por ser o compromisso mais externo/visível.
   - **Momento da geração**: quando a data de referência da ÚLTIMA
     ocorrência + intervalo (7/14 dias ou 1 mês) já chegou ou passou, no
     fuso horário da organização — sem antecedência extra. Job diário
     cobre isso com no máximo 1 dia de atraso.
   - **Desativar recorrência** = editar `recurrence_type` da ÚLTIMA
     ocorrência da série para `NONE` na tela já existente
     (`task-edit-form.tsx`) — nenhuma coluna nova precisa disso.
   - **Nova ocorrência**: começa na primeira etapa ativa do Kanban (por
     `position`), nunca herda a etapa da ocorrência anterior; `drive_links`
     nunca é herdado; as três datas (prazo/captação/publicação) são
     deslocadas pelo mesmo número de dias, preservando o espaçamento
     relativo entre elas.
   - **Idempotência/concorrência**: índice único "cheio" (não parcial —
     mesmo motivo de `20261207110100_fix_contract_payable_idempotency_indexes.sql`,
     upsert do PostgREST não infere índice parcial) em
     `(recurrence_source_task_id, recurrence_anchor_date)` — duas
     execuções concorrentes do job nunca duplicam a mesma ocorrência.
   - **Preservação de tarefas concluídas**: o módulo só faz `INSERT`,
     nunca `UPDATE` em uma tarefa existente — nenhuma tarefa já
     concluída/arquivada é tocada.
   Se a prioridade real de negócio entre publish_date/capture_date/
   production_deadline, ou o momento exato de geração, for diferente do
   assumido aqui, é um ajuste pequeno e localizado (ordem do `coalesce`
   e/ou antecedência em `nextAnchorDate`), não uma migration nova.
65. **Etapa 4 (consolidação financeira) — correção de concorrência em
   pagamentos parciais e de faturamento além da vigência contratual.**
   Duas correções de causa raiz encontradas ao revisar "pagamentos
   parciais concorrentes" e "renovação e rescisão" (itens explícitos da
   Etapa 4):
   - **Atomicidade de pagamentos**: `registerReceivablePayment`/
     `registerPayablePayment` faziam leitura→validação→insert→update em
     passos separados no client, sem lock — duas chamadas concorrentes
     (dois pagamentos parciais simultâneos) podiam ambas passar a
     validação "soma ≤ valor da conta" antes de qualquer `insert`,
     resultando em pagamento registrado além do valor da conta. Corrigido
     com duas RPCs `SECURITY DEFINER` (`register_receivable_payment`,
     `register_payable_payment`, migration `20261209110000`) que fazem
     `select ... for update` na conta antes de validar e gravar,
     serializando chamadas concorrentes na mesma linha. Validado com
     teste de concorrência real (dois processos `psql` paralelos) em
     Postgres local descartável: exatamente um dos dois pagamentos foi
     aceito, o outro recebeu `QARVON_PAYMENT_EXCEEDS_AMOUNT`.
   - **Faturamento além da vigência**: `generateReceivablesForOrganization`
     gerava mensalidade de contratos `RECURRING` baseado só em
     `status = 'ACTIVE'`, sem checar `starts_at`/`ends_at` — um contrato
     cuja vigência já tinha terminado (mas cujo status não foi
     manualmente atualizado a tempo) continuava sendo faturado
     indefinidamente, e um contrato com `starts_at` futuro podia ser
     cobrado antes de começar. Corrigido comparando o mês-calendário da
     competência com `starts_at`/`ends_at` (mesma convenção de "uma
     mensalidade por competência, nunca fração de mês" já usada no resto
     da função) — um contrato que começa ou termina no meio do mês ainda
     gera a mensalidade inteira daquele mês, mas nenhum mês fora da
     vigência contratual é faturado.
   Nenhuma das duas correções altera o schema de negócio nem a regra de
   "uma mensalidade por mês de competência" já aprovada — são correções
   de bug, não mudança de regra.
66. **Etapa 4 — mesmo bug de vigência também existia em despesas
   recorrentes.** Ao revisar "despesas recorrentes" (item explícito da
   Etapa 4) depois de corrigir o filtro de vigência de contratos (#65),
   encontrado o mesmo tipo de problema em
   `generatePayablesForOrganization`: o limite superior de `starts_at`
   usava `clampDay(year, month, 28)`, excluindo incorretamente templates
   de despesa recorrente que começam nos dias 29–31 do mês vigente (em
   meses com 29 a 31 dias). Corrigido com a mesma comparação por
   mês-calendário (`slice(0, 7)`) já usada em contratos — consistência
   entre as duas funções de geração financeira.
67. **Etapa 5 (segurança) — bug crítico de disponibilidade em
   `proxy.ts`: agendamento público e jobs periódicos ficavam totalmente
   bloqueados.** O matcher de `proxy.ts` só excluía `api/health` e
   `api/integrations` da verificação de sessão Supabase, e
   `lib/supabase/public-paths.ts` só reconhece `/login` como rota
   pública. Como resultado, `/agendar/[token]` (e
   `/agendar/cancelar|reagendar/[token]`, link público de agendamento
   comercial — nenhuma sessão, só o token na URL) e os três
   `POST /api/jobs/*` (autenticados por Bearer token, chamados pelo cron
   do EasyPanel sem cookie nenhum) eram redirecionados para `/login`
   antes de qualquer lógica própria rodar — exatamente o mesmo padrão de
   falha já documentado no comentário original do arquivo para
   `api/integrations` (redirect preserva o método, então um `POST`
   acaba em `405` em `/login`, que só aceita `GET`). Isso significa que,
   sem esta correção, nenhum lead externo conseguiria agendar reunião
   pelo link público, e nenhum dos três jobs periódicos (geração
   financeira, recorrência de produção, sync Meta Marketing) funcionaria
   em produção. Corrigido adicionando `agendar` e `api/jobs` à exclusão
   do matcher — mesmo raciocínio já usado para `api/health`/
   `api/integrations`. Não é mudança de regra de negócio, é correção de
   um bug que impediria a V1 de funcionar em produção; validação manual
   explícita exigida pelo proprietário na aplicação hospedada
   (`docs/DEPLOY_CHECKLIST.md` §9).
68. **Etapa 5 (segurança) — policies de INSERT diretas em
   receivable_payments/payable_payments reabriam a falha de atomicidade
   que a RPC acabou de corrigir.** Ao revisar RLS/RPCs/permissões,
   encontrado que as tabelas `receivable_payments` e `payable_payments`
   ainda tinham policy de INSERT para `authenticated` (criadas junto com
   as tabelas, migrations `20261207100100`/`100200`, de quando
   `registerReceivablePayment`/`registerPayablePayment` inseriam a linha
   diretamente pelo client autenticado, sem lock). Desde
   `20261209110000_atomic_payment_registration_rpcs.sql` (#65), o único
   caminho de escrita da aplicação passou a ser as RPCs
   `SECURITY DEFINER` com `select ... for update` — mas a policy de
   INSERT antiga continuava ativa, permitindo que qualquer usuário
   autenticado inserisse uma linha diretamente via PostgREST,
   contornando completamente o lock e a validação da RPC (reabrindo a
   mesma condição de corrida que `register_receivable_payment` foi
   criada para eliminar). Corrigido removendo as duas policies
   (`20261209120000_remove_direct_payment_insert_policies.sql`) — mesmo
   padrão já usado em `lead_stage_history` (escrita só pela função
   transacional, nenhuma policy de INSERT direta). RPC `SECURITY
   DEFINER` ignora RLS, então não precisa de policy para funcionar;
   confirmado por leitura de código que nenhum outro lugar da aplicação
   insere nessas tabelas diretamente (só leitura, em
   `lib/finance/metrics.ts`/`queries.ts`). Validado localmente (Postgres
   descartável) que a migration remove as duas policies sem erro.
69. **Validação do Google Calendar em produção — dois bugs reais
   encontrados e corrigidos separadamente.**
   - **Redirecionamento para o hostname interno do container.**
     `app/api/google/oauth/callback/route.ts` construía todo
     redirecionamento (sucesso e erro) com `new URL(path, request.url)`.
     Atrás do proxy reverso do EasyPanel, o processo Next.js só vê o
     hostname interno do container (confirmado nos logs de produção:
     `https://0.0.0.0:3000/...`), nunca o domínio público — o navegador
     do usuário era redirecionado para um endereço que não existe fora
     do container. Corrigido com `getPublicAppOrigin()`
     (`lib/google/oauth.ts`), que deriva a origem de
     `GOOGLE_OAUTH_REDIRECT_URI` (a única variável já configurada e
     verificada contra o Google Cloud Console) — nunca
     `request.url`/`request.nextUrl.origin` nem o header
     `Host`/`X-Forwarded-Host` (controlado pelo cliente). O fluxo de
     `start/route.ts` e a troca do `code` por token já usavam
     `GOOGLE_OAUTH_REDIRECT_URI` corretamente; só os redirecionamentos
     internos do callback tinham o problema. Proteção anti-CSRF (cookie
     `google_oauth_state`) e os cookies do fluxo preservados sem
     alteração.
   - **`save_failed`: pgcrypto não resolvido em `extensions`.** Logs de
     produção confirmaram `SQLSTATE 42883`:
     `function public.pgp_sym_encrypt(text, text) does not exist` — o
     mesmo problema já corrigido para a Meta Marketing API em
     `20261207140000_fix_meta_marketing_pgcrypto_search_path.sql`
     (pgcrypto instalado em `extensions`, não em `public`, nesta
     instância). As RPCs do Google Calendar
     (`upsert_google_calendar_connection`, `get_google_refresh_token`)
     nunca tinham sido corrigidas. Auditoria global (buscando
     `pgp_sym_encrypt`/`pgp_sym_decrypt` em todas as migrations)
     encontrou **mais duas funções com o mesmo bug, nunca corrigidas**:
     `upsert_meta_integration`/`get_meta_access_token` — a integração
     Meta Conversions API (CAPI), mais antiga que a Meta Marketing API,
     e que a correção anterior não cobriu (tratou só
     `meta_marketing_*`). Corrigidas as quatro funções na mesma migration
     (`20261209130000_fix_google_pgcrypto_and_audit_other_integrations.sql`)
     — só a qualificação de schema muda (`extensions.pgp_sym_*`), mesmas
     assinaturas/grants/`SECURITY DEFINER`/`search_path = ''`, nenhum
     token existente tocado. Validado localmente (Postgres descartável,
     `pgcrypto` instalado em `extensions`) com roundtrip real de
     cifragem/decifragem para as duas integrações, incluindo o caso de
     chave errada (deve falhar, nunca decifrar silenciosamente errado).
   - Logs de erro do callback (`console.error`) tornados estruturados:
     incluem `organizationId`/`profileId`/código do erro da RPC, nunca o
     `refresh_token`, o `code` OAuth ou a chave de cifragem.
   Nenhuma chave foi rotacionada, nenhuma credencial real foi usada,
   nenhuma migration antiga foi editada — correção via migration nova,
   validação só em Postgres local descartável com dados fictícios.
70. **Limpeza de dados operacionais de teste — scripts SQL manuais, fora
   de `supabase/migrations/`, decisões de classificação tabela por
   tabela.** Pedido explícito: nenhuma funcionalidade de "reset" dentro
   do ERP — a limpeza geral é um script SQL executado manualmente pelo
   proprietário, uma única vez. Entregue em `supabase/maintenance/`
   (nunca aplicado automaticamente, diferente de `supabase/migrations/`):
   `00_eventos_google_calendar_para_conferencia.sql` (leitura),
   `01_diagnostico.sql` (leitura), `02_limpeza.sql` (transacional,
   idempotente, restrito a `:org_id`), `03_validacao.sql` (leitura).
   Auditoria do schema efetivamente implementado (nenhum nome de tabela
   presumido) encontrou 38 tabelas operacionais e a ordem real de
   dependências entre elas (ver comentários em `02_limpeza.sql`).
   Decisões de classificação que não estavam explícitas no pedido:
   - `ad_accounts` **nunca é removido** — só `client_id` é posto `null`
     para contas vinculadas a um cliente que está sendo removido (pedido
     explícito: "removendo somente os vínculos com clientes excluídos").
     `campaigns`/`ad_sets`/`ads`/`ad_metrics_daily`/`budget_periods`/
     `optimization_logs`/`meta_marketing_alerts`/`sync_log` SÃO
     removidos (métricas/histórico importados, não a conta em si).
   - `lead_sources`/`lost_reasons` tratados como catálogo de configuração
     (mesmo padrão de `pipeline_stages`/`production_stages`) —
     preservados, nunca removidos junto com os leads.
   - `public_booking_links`/`appointment_action_tokens` removidos junto
     com `leads`/`appointments` (são operacionais, vinculados a um lead
     específico, não configuração).
   Validado em Postgres local descartável com as **107 migrations reais
   do repositório aplicadas** (não um schema minimalista reconstruído à
   mão) — garante que a ordem de dependências dos scripts bate com o
   schema de verdade. Testado: limpeza completa, idempotência (segunda
   execução sem erro, 0 linhas afetadas), preservação de tabelas de
   configuração/integração, e que `ad_accounts` fica sem vínculo mas não
   é removido.
71. **Exclusão/cancelamento/estorno — autonomia do proprietário para
   corrigir registros, sem SQL (migration `20261209140000`).** Princípio
   geral (CLAUDE.md §6): um registro SEM efeito de negócio ainda
   registrado pode ser excluído de verdade; um registro que JÁ
   representa um fato de negócio nunca é apagado — tem
   cancelamento/encerramento ou estorno em vez de DELETE.
   - **Estorno de pagamentos** (`reverse_receivable_payment`/
     `reverse_payable_payment`): nunca apaga a linha do pagamento — marca
     `reversed_at`/`reversed_by` e recalcula o status da conta a partir
     da soma dos pagamentos NÃO estornados. Mesmo padrão de lock
     (`select ... for update`) das RPCs de pagamento atômico
     (`20261209110000`), para não haver condição de corrida entre um
     novo pagamento e um estorno simultâneos.
   - **Exclusão definitiva de rascunhos**: `proposals`/`contracts`/
     `contract_versions` em DRAFT ganham policy de DELETE restrita a
     esse status (mesmo padrão de
     `20261206130100_allow_proposal_items_delete_when_draft.sql`).
     Proposta/contrato já formalizado continua imutável — exclusão
     silenciosamente bloqueada pela RLS (0 linhas afetadas, sem erro de
     permissão), nunca um DELETE físico.
   - **Exclusão de clientes/leads/tarefas de produção/comentários sem
     dependência**: nenhuma FK do schema usa `ON DELETE CASCADE`
     (auditado em todas as migrations) — a policy de DELETE só precisa
     isolar por organização; o próprio Postgres rejeita a exclusão com
     erro de FK se existir qualquer dependente, sem a policy precisar
     enumerar cada caso.
   - **RPCs de diagnóstico** `get_client_deletion_blockers`/
     `get_lead_deletion_blockers` (SQL `stable`, SECURITY INVOKER, não
     DEFINER — cada contagem já roda sob as policies de SELECT normais
     do chamador): mostram à UI o que impede a exclusão ANTES de
     tentar o DELETE, em vez de um erro de FK genérico.
   - **Despesa recorrente**: `setRecurringExpenseTemplateActive`
     (`lib/finance/mutations.ts`) reaproveita a coluna `active` já
     existente — `generatePayablesForOrganization` já filtra
     `active = true`; desativar interrompe a recorrência sem apagar o
     template nem as contas já geradas.
   - **Tarefa de produção**: "exclusão" continua sendo arquivamento
     (`archived_at`) quando já há comentário/histórico — mas uma tarefa
     sem nenhum comentário/histórico ainda pode ser excluída de verdade
     (`deleteProductionTask`), por FK RESTRICT. Comentários não têm
     valor de negócio fora da tarefa — exclusão definitiva sempre
     (`deleteProductionTaskComment`).
   Validado em Postgres local descartável (107 migrations reais +
   `20261209140000`, dados fictícios): registro e estorno de pagamento
   com recálculo de status (PAID → estornado → PENDING), estorno duplo
   rejeitado (`QARVON_PAYMENT_ALREADY_REVERSED`), `get_client_deletion_
   blockers`/`get_lead_deletion_blockers` com contagem correta, exclusão
   de cliente/proposta DRAFT sem dependência, exclusão de proposta SENT
   bloqueada pela RLS (0 linhas), exclusão de cliente/lead com
   dependência bloqueada por FK RESTRICT. `npm run typecheck`/`lint`/
   `test`/`build` passam (555 testes, incluindo os novos para as
   mutations TypeScript). UI (telas de exclusão/cancelamento/estorno,
   padronização Editar/Excluir/Arquivar/Cancelar/Estornar/Restaurar) e
   a auditoria sistemática de todas as telas de cadastro (Etapas 3 e 5
   do pedido) ainda não foram implementadas nesta etapa — ver
   `docs/PROGRESS.md`.


---

## Masterplan 2027 — decisões aprovadas (2026-12-13)

Aprovadas pelo proprietário. Contexto em `docs/2027-DECISIONS.md`.

- **D1** — O Executive Cockpit é um módulo privado dentro do Qarvon OS.
- **D2** — O Qarvon OS pode armazenar indicadores **agregados** da Santtorini, exclusivamente via API segura: sem banco, credenciais ou dados pessoais compartilhados.
- **D3** — Acesso ao Cockpit para os dois sócios, por permissão executiva explícita, independente do papel `ADMIN` e protegida por RLS.
- **D4** — A Santtorini será uma conta interna (tráfego, produção, planejamento, experimentos, relatórios), sem gerar MRR, receita fictícia, inadimplência ou distorção nas métricas comerciais.
- **D5** — `SALES` não acessa financeiro, contratos completos nem indicadores executivos; mantém só o necessário ao comercial.
- **D6** — Contas financeiras inativas continuam no saldo consolidado enquanto tiverem saldo, respeitando filtros explícitos, sem aceitar novas movimentações.
- **D7** — O briefing executivo fica inicialmente só dentro do Cockpit.

D3, D4 e D5 estão decididas, **ainda não implementadas** (backlog B13, B14, B21).

### Fase 02 (2026-12-13)

- **Renovação:** o contrato novo cobra o mês da virada, cheio, sem pro rata. Se o anterior já tiver gerado o mês antes da ativação, essa cobrança permanece e o novo não gera outra. Uma renovação não rescindida por contrato.
- **`SALES`:** vê contratos apenas em resumo (cliente, título, status, vigência, valor), somente leitura.
- **Acesso executivo:** concedido só por SQL (`executive_access`), independente do papel.
- **`PRODUCTION`:** produção e agenda; clientes e tráfego somente leitura; sem comercial, contratos e financeiro.
- **Contas internas:** não aceitam contrato, recebível, serviço contratado nem negócio; cliente com esse histórico não pode ser reclassificado. Custos (contas a pagar) são permitidos.
- **Alertas de tráfego:** verba só é avaliada com coleta bem-sucedida de até 24 horas (padrão técnico, ajustável em `DEFAULT_MAX_DATA_AGE_HOURS`).

## Cockpit v1 (2026-12-13)
- MRR tem uma única definição (contratos); o dashboard comercial deixou de somar `client_services`.
- Cockpit não calcula métricas próprias: reutiliza as funções dos módulos e anota estado/fonte.
- Metas são arquivadas, nunca apagadas nem reescritas.
- Regras provisórias (rever com os sócios): 14 dias sem movimentação; atraso de rotinas 3 h/26 h; novos contratos por data de início.

## Financeiro — incrementos A e B (2026-12-14)
- Lançamento não é tabela nova: é `receivables` (receita) e `payables` (despesa), agora com cliente e fornecedor opcionais. Contratos continuam exigindo cliente.
- Recorrência de receita usa `recurring_expense_templates.kind = 'REVENUE'` (nome da tabela mantido). Não entra no MRR, que segue só contratual.
- `NON_OPERATING` (aporte, empréstimo, amortização, lucros): movimenta caixa, fica fora de DRE, receita/despesa (caixa e competência) e receita prevista. Juros de empréstimo são despesa operacional.
- Transferência entre contas é registro próprio, estornável, nunca lançamento.
- Saldo de abertura (colunas próprias; `initial_balance` preservado) é o saldo no início do dia de referência: a partir dele só contam liquidações dessa data em diante; consultas de datas anteriores não mudam.
- Agendado não é liquidado: exige registro manual com data efetiva não futura.
- Receita de conta interna continua proibida; lançar sem cliente.
- Lançamento gerado por contrato/recorrência não permite alterar valor, competência nem cliente.

## Financeiro — incremento C (2026-12-14)
- Projeção nunca grava lançamentos; uma única função (`lib/finance/projection.ts`) atende Fluxo, Dashboard, Cockpit e perfil do cliente.
- "Esta e as próximas" encerra o modelo anterior e cria outro, levando os títulos já gerados; "somente uma" lança (ou altera) apenas aquela competência. Títulos com liquidação ou cancelados não têm valores alterados.
- LTV histórico é registro só de inclusão (`client_ltv_records`); a data de início usa `clients.relationship_started_at`.
- Contas internas não têm LTV nem receita recorrente.

## Conclusão do financeiro (2026-12-14)
- Carteira: ativa = ACTIVE ou PAUSED; encerrada = CHURNED. Médias só com histórico completo (LTV histórico informado, ou relacionamento iniciado após o corte). Contas internas fora.
- Modalidade: usa a categoria de receita do título ou o rateio completo do contrato; sem isso o valor fica "não atribuído". O LTV histórico nunca é distribuído.
- CAC: campo opcional no registro de LTV do cliente; LTV/CAC = soma dos LTVs / soma dos CACs apenas dos clientes com ambos.
- Importação: lote atômico, mesmo arquivo recusado enquanto aplicado, nenhum cadastro criado automaticamente. Reversão cancela, nunca apaga; liquidados ou alterados são mantidos.
- Período "Desde 2027" é o padrão dos painéis a partir de 01/01/2027.
- Futuro extrato CSV/OFX: basta um leitor que devolva a mesma tabela (`lib/finance/import/csv.ts`); conciliação não implementada.

## Sincronização retomável, push comercial e agendamento público (2026-12-21)
- A sincronização da Meta é uma fila de lotes persistida em `sync_log` (reserva com validade, heartbeat, checkpoint gravado na mesma transação dos dados). Qualquer processo pode continuar; o limite de 30 minutos deixou de existir.
- O app tem um worker interno (`instrumentation.ts`, só em produção; `BACKGROUND_WORKER=off` desliga). O cron continua agendando as sincronizações periódicas. Sem serviço externo novo.
- Aviso de lead/reunião nasce em um outbox gravado por gatilho na transação do cadastro; falha do aviso nunca derruba formulário ou reserva. Só lead **novo** captado automaticamente gera aviso.
- Título do push sempre identifica o evento; nome do lead tem preferência própria. Telefone, e-mail e respostas nunca vão no aviso.
- Agendamento público mostra horários no fuso do tipo de agendamento (antes: fuso do aparelho), com aviso quando o aparelho está em outro fuso.
- Nome público do anfitrião configurável; "Administrador" é substituído pelo nome da organização.
- Recontato (lead existente preenche de novo) avisa uma vez por submissão; retentativa/recarga não repete, e sessão com as mesmas respostas no mesmo formulário em até 2 min é tratada como duplicidade técnica. Substitui o "só lead novo" acima.
- Excluir o lead não apaga o histórico do aviso: o texto é anonimizado e o aviso arquivado.

## Mesa comercial por lead (2026-12-27)
- Diagnóstico e negociação gravados em `commercial_records`, versionados e imutáveis, somente pela RPC `save_commercial_record`.
- Preço, custo e margem: somente ADMIN. SALES vê diagnóstico. PDF autenticado, sem link público, sem custos/margem/preço de módulo.
- Motor growth 1.3.0 acrescenta vendas/receita limitadas pela capacidade sem alterar os campos anteriores.

## Motor de notificações — Etapa 1 (2026-12-28)
- Avisos gerenciais só para ADMIN. Na tela bloqueada, ADMIN sem preferência salva vê cliente e valores; preferência salva é respeitada.
- Tudo nasce desligado. Com o tipo "Ativo" no motor, o push antigo do mesmo alerta não é enviado; desligado ou em simulação, o push antigo continua.
- Ativação: técnicos, saldo e verba já abertos avisam; desempenho já aberto fica em silêncio e entra no reaviso do dia seguinte.
- Uma ocorrência por (cliente, tipo, assunto). Mudança de faixa de saldo reavisa sem abrir outra. No máximo um aviso de abertura por assunto por dia.
- Sem limites por cliente nesta etapa: entram junto com os detectores que os usam, no mesmo JSON de configuração.

## Motor de notificações — Etapa 2 (2026-12-28)
- Detectores e relatório rodam a partir das 8h, sobre o dia anterior. Sincronização atrasada: nada é aberto nem encerrado; o relatório espera até 10h e então informa que os números estão indisponíveis.
- Uma ocorrência por (cliente, indicador, objetivo). Precedência quando as referências discordam: média dos 7 dias, semana vs semana, mesmo dia da semana anterior, anteontem.
- Sem volume mínimo (pedido do proprietário). Sem investimento no período atual não há comparação. Campanhas pausadas encerram em silêncio.
- Boa notícia (custo caiu, volume ou ROAS subiu) avisa uma vez, sem reaviso nem "recuperado".
- CTR e CPC dos detectores são de link; sem o dado não há aviso (nunca substituído pelo de todos os cliques).

## Motor de notificações — ajustes (2026-12-28)
- Relatório externo não leva saldo, autonomia nem meta interna, salvo se marcado.
- Desempenho só é avaliado com sincronização concluída a partir das 6h (fuso da conta) e com os conjuntos somando ao menos 90% do total da conta no dia.
- O resumo geral continua ligado até o proprietário desmarcar (é comportamento que já existia).

## WhatsApp Cloud API — módulo inicial para App Review (2026-12-30)
- Módulo isolado em `lib/whatsapp`, direto na Graph API oficial, sem BSP. Não compartilha código, token nem tabela com Marketing API/CAPI.
- Uma única conexão por variáveis de ambiente, restrita à organização de `WHATSAPP_ORGANIZATION_ID` e a ADMIN. Falha fechada.
- Envio só para `WHATSAPP_TEST_RECIPIENT`, validado no servidor. POST de envio sem retry (evitar duplicidade).
- "Aceita" é o estado máximo exibido: entrega e leitura exigem webhooks.
- Expansão (Embedded Signup, tokens por cliente): trocar a origem de `WhatsAppConnection` (hoje `config.ts`) por tabela cifrada por organização.
