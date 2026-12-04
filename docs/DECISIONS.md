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
6. **Métricas de conversão (`leads`, `conversations_started`,
   `purchases`, `add_to_cart`) somam uma lista de `action_type`
   candidatos, não um valor único.** O mesmo resultado de negócio pode
   aparecer sob `action_type` diferentes dependendo do objetivo/
   posicionamento da campanha (confirmado em `docs/REFERENCES.md`,
   itens 2 e 3) — `lib/meta-marketing/action-types.ts` documenta a lista
   usada por métrica, revisável quando houver dados reais de uma conta
   conectada.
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
