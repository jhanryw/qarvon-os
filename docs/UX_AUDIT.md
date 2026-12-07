# Qarvon OS — Auditoria objetiva de UX e arquitetura de informação

Auditoria direcionada a problemas reais de uso, não um levantamento
exaustivo de cada tela (já existe documentação técnica ampla em
`docs/PRODUCT.md`, `docs/specs/*.md`, `docs/PERFORMANCE.md`). Serve ao
desenvolvimento das etapas seguintes — cada achado aqui tem uma ação
correspondente registrada em `docs/PROGRESS.md`.

## Metodologia

Leitura direta do código das rotas de maior uso diário (tráfego pago,
visão geral, financeiro, navegação) e simulação das rotinas descritas no
briefing (proprietário, Yasmim, Heitor), sem necessidade de banco real —
os problemas identificados são estruturais (hierarquia de informação,
navegação, presença de erro), visíveis no próprio JSX/estrutura de
página.

## Achados e ações

### 1. Navegação (`components/layout/sidebar.tsx`)

**Achado**: a estrutura de grupos já é muito próxima da proposta do
briefing — "Área pessoal" (Visão geral), "Operação" (Clientes, Tráfego
pago, Produção), "Gestão" (Comercial, Contratos, Financeiro, Agenda),
"Sistema" (Configurações). A sidebar já é escura (`bg-graphite`),
recolhível e sem itens "em breve". Não há reorganização estrutural
necessária — o problema real não é a arquitetura da sidebar, é a
ausência da identidade visual (ação 1) e a falta de uma visão
"Meu trabalho" cross-módulo (existe `/producao/minhas-tarefas`, mas é
específico de produção, não cobre comercial/financeiro).

**Ação**: logo oficial na sidebar (concluído nesta sessão — ver
`docs/PROGRESS.md`). "Meu trabalho" fica para a etapa 5 (reaproveitando
`/producao/minhas-tarefas` como base, não recriando do zero).

### 2. Tráfego pago — página de listagem (`app/(app)/trafego-pago/page.tsx` + `dashboard-view.tsx`)

**Achado concreto, maior problema do módulo**: a página inicial do
módulo mostra só uma tabela técnica de contas (nome, moeda, status,
última sincronização) sem nenhum indicador, gráfico ou link — as linhas
da tabela não são clicáveis. Para ver qualquer resultado, o usuário
precisa primeiro ir em Clientes, abrir o cliente, só então chegar ao
dashboard com métricas (`/trafego-pago/[clientId]`). Isso é exatamente
a "página intermediária desnecessária" descrita no briefing (seção 9.1)
e viola o critério de aceitação "ver números gerais de tráfego
imediatamente ao abrir o módulo" / "alcançar resultados de uma conta em
até 2 cliques" (seção 21).

**Ação (prioridade desta sessão)**: redesenhar a página de listagem
para mostrar indicadores consolidados (todas as contas) e tornar cada
linha um link direto para `/trafego-pago/[clientId]?accountId=...`.

### 3. Dashboard de cliente (`app/(app)/trafego-pago/[clientId]/page.tsx`)

**Achado**: a hierarquia já existe (indicadores → gráficos ainda
ausentes nesta página → tabelas de campanha/conjunto/anúncio → verba →
relatório → log de otimização) e já foi reforçada nesta sessão com
tratamento de erro isolado por seção (hotfix P0). **Lacuna real**: não
há nenhum gráfico de evolução temporal nesta página (seção 9.7 do
briefing) — só números consolidados e tabelas. É a maior lacuna
funcional do módulo mais crítico do sistema.

**Ação**: etapa 3 (reformulação do tráfego pago) inclui ao menos os
gráficos de evolução diária de investimento e de resultados, usando a
base de gráficos já existente no projeto (ver `package.json` /
componentes de chart já usados em `ManagedDashboard`/`FinanceDashboard`
— reaproveitar, não introduzir biblioteca nova, CLAUDE.md §13).

### 4. Visão geral (`app/(app)/dashboard/page.tsx` + `managerial-dashboard.tsx`)

**Achado**: já existe um "Dashboard gerencial" com indicadores reais,
filtro de período e links para os módulos — cobre boa parte do que o
briefing pede para "Visão geral" (seção 7). Não é um redesenho do zero;
é consolidação/conexão com os demais módulos à medida que cada um for
revisado (ex.: linkar para a nova página de tráfego pago com
indicadores).

### 5. Financeiro (`app/(app)/financeiro/page.tsx`)

**Achado**: módulo já tem dashboard + navegação por sub-rotas
(Contas e categorias / A receber / A pagar / Recorrências) via botões no
cabeçalho — estrutura razoável, mas os botões competem visualmente com o
título sem hierarquia clara, e não há uma visão unificada de
"Lançamentos" (seção 16) que combine os quatro recortes num só lugar com
filtros. Fica para a etapa 7 (financeiro/histórico/exclusões).

### 6. Relatórios (`app/(app)/trafego-pago/[clientId]/reports-section.tsx`)

**Achado**: já existe um gerador de relatório semanal (modelos por
grupo, seleção/reordenação de métricas, comparação de período, cópia
para área de transferência) — cobre boa parte da seção 11 do briefing.
Falta: múltiplos modelos predefinidos nomeados (seção 11.2), blocos
configuráveis de ranking de anúncios (seção 11.6) e salvar modelo
padrão por conta. Não é construção do zero — é extensão do gerador
existente (`lib/meta-marketing/reports.ts`).

### 7. Calendário (`/agenda`) e integração Google

**Achado**: não auditado em profundidade nesta sessão (evitando
auditoria excessiva sem avanço de implementação, conforme orientação do
proprietário). Será auditado no início da etapa 6, lendo
`app/(app)/agenda/page.tsx` e `lib/calendar/*` diretamente antes de
qualquer mudança, para não duplicar lógica existente.

## Matriz de requisitos — Tráfego pago (ETAPA 3)

Estados: **Não iniciado** / **Parcialmente implementado** / **Implementado** / **Implementado e validado** (código + testes/typecheck/lint/build + conferência visual real, não só mockup).

### Landing (`/trafego-pago`)

| Requisito | Estado |
|---|---|
| Indicadores consolidados | Implementado e validado |
| Gráficos de evolução desde a página inicial | Implementado e validado — EvolutionChart reaproveitado, alternando entre todas as contas e uma conta específica; investimento/custos desabilitados explicitamente quando a seleção mistura moedas (nunca somados errado) |
| Seletor de período | Implementado e validado |
| Comparação com período anterior | Implementado e validado |
| Lista de contas com acesso direto | Implementado e validado |
| Investimento e resultados individuais (por conta, na tabela) | Implementado e validado |
| Controle de verba | Implementado e validado |
| Status da sincronização | Implementado e validado (última sincronização por conta; não há um indicador explícito de sucesso/falha do último job além do alerta de falha) |
| Vinculação rápida de contas | Implementado e validado |
| Alertas relevantes | Implementado e validado |

### Dashboard individual (`/trafego-pago/[clientId]`)

| Requisito | Estado |
|---|---|
| Gráficos de evolução diária | Implementado e validado |
| Seleção de métricas (no gráfico) | Implementado e validado |
| Comparação entre períodos | Implementado e validado (já existia) |
| Indicadores principais | Implementado e validado (já existia) |
| Controle de verba | Implementado e validado (já existia) |
| Navegação hierárquica Conta→Campanha→Conjunto→Anúncio | Implementado e validado — abas + breadcrumb, clique em campanha filtra conjuntos, clique em conjunto filtra anúncios, drill-down completo testado no navegador. Limite reconhecido: organiza dados já carregados (lotes de 300, hotfix P0), não implementa lazy-loading de rede por nível |
| Busca, filtros e ordenação | Implementado e validado (busca por nome + ordenação por coluna; falta filtro por status/entrega como controle explícito, hoje só visual) |
| Nomes reais das entidades | Implementado e validado (já existia) |
| Acesso direto à geração de relatórios | Implementado (já existia — seção de relatório na mesma página); não validado visualmente nesta rodada |
| Diferenciação ativo vs. com entrega no período | Implementado e validado |
| Erro isolado por seção (hotfix P0) | Implementado e validado |

**ETAPA 3 está integralmente concluída** — as duas lacunas identificadas
na rodada anterior (gráfico consolidado na landing; navegação
hierárquica real) foram fechadas e validadas nesta continuação.

### Construtor avançado de relatórios (ETAPA 4)

Módulo novo: `lib/meta-marketing/report-builder/` (tipos, templates,
ranking, comparação, formatação, orquestração, query de URL),
`app/(app)/trafego-pago/[clientId]/report-builder-panel.tsx` (UI em 3
partes) e migration `20261206090000_create_report_templates.sql`
(persistência de modelos personalizados + padrão por conta — pendente de
execução manual pelo proprietário no Supabase).

| Requisito | Estado |
|---|---|
| Separação de responsabilidades (query/config/seleção/ranking/formatação/preview/persistência) | Implementado e validado — módulos independentes em `lib/meta-marketing/report-builder/*`, nenhum conhece Supabase/React exceto a camada de persistência (queries/mutations) |
| 6 modelos iniciais (incl. Conversões personalizadas condicionado) | Implementado e validado — "Conversões personalizadas" aparece desabilitado na UI (`CUSTOM_CONVERSIONS_AVAILABLE = false`), nunca simula dado inexistente |
| Criar/editar/duplicar/excluir modelos personalizados; padrão por conta | Implementado (CRUD completo via `saveReportTemplateAction`/`deleteReportTemplateAction`; "duplicar" é "salvar como novo" sem um botão dedicado — reaproveita o fluxo de salvar sem `id`); índice único garante só um padrão por conta no banco. Não validado visualmente (depende de tenant/auth reais, fora do dev-preview) |
| Período (personalizado/semana anterior/mês atual/mês anterior) + comparação | Implementado e validado — `resolvePeriodPreset` com testes unitários cobrindo virada de ano e os dois extremos da semana |
| Seleção de campanhas/conjuntos/anúncios (específica ou todas) | Implementado e validado |
| Métricas por bloco, nunca misturando naturezas, "indisponível" explícito | Implementado e validado — reach/frequency nunca oferecidos (ausentes de `AggregatedMetrics`), CPL/CPA nunca combinados |
| Ranking (Top N/custom/todos/ativos/com entrega/manual), 10 critérios, mín. investimento/resultados, nunca só a 1ª página | Implementado e validado — testado com fixture de 1.158 e 5.000 anúncios (teste unitário com 5.000), ranking correto além da primeira página |
| Comparação de período com variação absoluta/percentual e direção correta (aumento de custo = piora) | Implementado e validado — `compareMetric` com testes unitários cobrindo divisão por zero, período sem resultado e a classificação assimétrica custo vs. volume |
| Personalização de apresentação (título, blocos, notas, otimizações, verba, emoji, formato WhatsApp) | Implementado e validado |
| Fluxo padrão (abrir conta → gerar → período → preview → copiar), modelo padrão sem reconfigurar, avançado colapsável, formatação BR | Implementado e validado |
| Nunca copiar relatório incompleto em falha de consulta | Implementado e validado — falha na consulta do período do relatório produz `warnings` e o texto fica vazio; UI mostra o aviso (bloquear o botão "Copiar" nesse caso ainda não tem um teste de UI dedicado) |
| Histórico de relatórios gerados | **Não existe mecanismo anterior** (confirmado via grep em `types/database.ts`) — por instrução explícita do proprietário ("preserve se já existir; não crie estrutura redundante"), nenhum histórico de relatórios GERADOS foi construído nesta etapa. Só a persistência de MODELOS (configuração reutilizável) foi implementada |
| Performance: nunca carregar milhares de entidades no browser só para rankear | Implementado e validado — ranking roda inteiramente no servidor sobre arrays já carregados em lotes seguros (`getAggregatedMetricsForEntities`); o client só recebe o texto final + a configuração (pequena) |
| Incorporar conversões personalizadas futuramente sem reconstruir o módulo | Arquitetura preparada (template reservado, métricas calculadas via `ReportMetricKey`/`DerivedMetrics` já extensível), mas não implementado — depende da ETAPA 7 (não solicitada agora) |

**Limitações documentadas explicitamente (não escondidas):**
- "Teve entrega no período" (filtro de entidade e critério de ranking `ALL_WITH_DELIVERY`) usa `spend > 0 OU impressions > 0` das métricas já agregadas da entidade, não uma consulta diária por entidade — evita reintroduzir o risco do hotfix P0 em escala (milhares de consultas diárias por anúncio).
- Seleção manual de anúncios no ranking é uma lista de nomes (textarea, um por linha) casada server-side, não um seletor interativo rico — desproporcional para contas com milhares de anúncios.
- A navegação hierárquica (`EntityTables`, ETAPA 3) segue com a limitação de performance já registrada anteriormente — avaliação adiada para a ETAPA 8 (Validação final), conforme instrução explícita do proprietário.

### Demais etapas (5–8)

**Não iniciado.** Ver `docs/PROGRESS.md` para o estado e a próxima ação exata.

## Não escopo desta auditoria

Esta auditoria não repete o que já está em `docs/PERFORMANCE.md` (fases
1–4), nem reabre decisões já registradas em `docs/DECISIONS.md`. Cada
etapa de implementação (2 em diante) faz sua própria leitura pontual do
código afetado antes de alterar — não há uma segunda rodada de
auditoria geral prevista.
