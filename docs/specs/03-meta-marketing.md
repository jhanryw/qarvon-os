# Spec 03 — Meta Marketing API / Tráfego pago (Fase 2)

Status: fundação implementada nesta sessão (Etapa D) — migrations
(`ad_accounts`, `campaigns`, `ad_sets`, `ads`, `ad_metrics_daily`,
`sync_log`, `budget_periods`), tipos, funções puras de cálculo de verba e
indicadores derivados (`lib/meta-marketing/budget.ts`), esqueleto de
sincronização com lock de concorrência (`lib/meta-marketing/sync.ts`) e
dashboard consolidado inicial (`app/(app)/trafego-pago/`) — sem chamada
HTTP real: não existe app Meta for Developers configurado ainda
(`docs/SECURITY.md` §3). Schema: `docs/DATABASE.md` §"Fase 2". Decisões:
`docs/DECISIONS.md`. Pendências desta etapa: `docs/PROGRESS.md`.

Contexto: hoje a agência usa Adveronix (extração) + n8n (envio de
relatório por WhatsApp). Objetivo é substituir gradualmente por
funcionalidade interna — não um projeto de automação de WhatsApp (isso
continua manual, só o texto é gerado pelo ERP).

## 1. Escopo — somente leitura

A aplicação consulta e espelha a Meta Marketing API. **Nunca** cria,
edita, pausa/ativa campanha ou altera orçamento pela aplicação — toda
gestão continua no Meta Ads Manager (`docs/ARCHITECTURE.md` §18.2). A
Marketing API é um módulo independente da Meta Conversions API já
existente, mesmo sendo o mesmo provedor (`docs/ARCHITECTURE.md` §18) —
não compartilha credenciais, tabelas nem lógica.

Todas as contas de anúncio dos clientes estão vinculadas ao ambiente
empresarial (Business Manager) da agência.

## 2. Hierarquia de dados

`ad_accounts` → `campaigns` → `ad_sets` → `ads` (+ `creatives`), cada
conta podendo pertencer a múltiplos clientes é **não** permitido — a
relação é `client` 1:N `ad_accounts` (um cliente pode ter múltiplas
contas; uma conta pertence a um cliente). Ver `docs/DATABASE.md`.

## 3. Métricas

Suportar: investimento, alcance, impressões, frequência, CPM, CPC, CTR,
cliques, conversas iniciadas, custo por conversa, visitas ao perfil
(quando disponível), custo por visita ao perfil (quando disponível),
leads, CPL, compras, CPA, valor de conversão, ROAS, adições ao carrinho,
campanhas ativas/pausadas, comparação entre períodos.

Regras obrigatórias (`docs/DATABASE.md`):

- Diferenciar métrica **indisponível** de métrica com **valor zero**
  (nunca tratar ausência como 0).
- **Antes de consolidar o mapeamento de campos**, validar contra a
  documentação oficial vigente da Marketing API quais campos e
  `action_types` estão de fato disponíveis. Não inventar campo.
- Nunca somar alcance, frequência ou outra métrica não-aditiva
  indiscriminadamente entre dias/campanhas/anúncios — usar a agregação
  apropriada (ex.: alcance não é soma de alcances diários).
- Indicadores derivados (CPM, CPC, CTR, CPL, CPA, ROAS) calculados a
  partir do numerador/denominador corretos — nunca média simples de
  taxas já calculadas.
- Documentar configuração de atribuição, fuso horário e moeda usada.

## 4. Sincronização

- Frequência inicial proposta: ~1x/hora, configurável.
- Suporta: sincronização manual, programada, importação histórica
  (até 12 meses, conforme disponibilidade/limites da API), paginação,
  rate limit, retry com backoff, upsert idempotente, registro de falha,
  `last_synced_at`, prevenção de execução concorrente duplicada
  (`sync_log`), recuperação após interrupção.
- Dados recentes ficam sujeitos a revisão de atribuição — reconsultar
  janelas recentes mesmo já sincronizadas (não assumir que um dia já
  sincronizado está definitivamente fechado).
- Sem infraestrutura de filas complexa para ~8 clientes — jobs internos
  simples, compatíveis com Docker/Supabase self-hosted
  (`docs/DECISIONS.md`, `CLAUDE.md` §19 performance/§13 dependências).

## 5. Controle de verba

Verba não é obrigatoriamente mensal — períodos personalizados por
cliente (ex.: R$ 1.500 entre 15/jan e 15/fev; R$ 2.000 no mês-calendário;
R$ 500 para uma campanha específica; aportes extraordinários).

Cada período (`budget_periods`): cliente, conta(s) relacionadas, data
inicial/final, verba planejada, ajustes, investimento realizado (derivado
de `ad_metrics_daily`, nunca duplicado), verba restante, % consumido,
média diária, projeção de consumo, verba diária restante, status.

Diferenciar sempre: (1) verba planejada pelo cliente, (2) investimento
efetivamente consumido, (3) saldo financeiro disponível no Meta (quando
acessível) — nunca tratar (3) como equivalente a (1). Definir regra para
evitar dupla contabilização quando períodos/escopos se sobrepõem
(`docs/DATABASE.md`).

## 6. Dashboards

**Consolidado**: clientes monitorados, contas, verbas planejadas,
investimento realizado, verba restante, projeção, alertas, status das
contas, última sincronização. Tabelas compactas, acesso rápido ao
dashboard individual.

**Individual**: filtros por período/conta/campanha/conjunto/anúncio,
indicadores, evolução, tabela de desempenho, comparação temporal.
Gráfico só quando ajuda interpretação (avaliar Recharts se necessário,
`docs/DECISIONS.md` quando decidido). Nunca agregar moedas diferentes sem
conversão explícita.

## 7. Relatórios semanais

Toda segunda-feira, texto pronto para copiar/colar e enviar manualmente
pelo WhatsApp (semana anterior, segunda a domingo) — **sem envio
automático**. Modelos configuráveis por cliente, com indicadores
selecionáveis/reordenáveis, agrupados por tipo de objetivo: Mensagens e
WhatsApp, E-commerce, Reconhecimento de marca, Captação de leads (listas
de indicadores de cada grupo: ver briefing original /
`docs/DECISIONS.md` quando a implementação começar). Comparação
preferencialmente contra histórico do próprio cliente e metas
configuráveis — nunca "benchmark de mercado" genérico apresentado como
fato universal. Sem IA para gerar o texto (é determinístico).

## 8. Alertas

Investimento acima/abaixo do ritmo planejado, projeção acima da verba,
verba próxima do esgotamento, saldo financeiro baixo (quando disponível),
campanha desativada, custo por resultado acima da meta, ausência de
resultado, falha de sincronização. Limites configuráveis. Evitar
duplicidade/excesso de notificação.

## 9. Histórico de otimizações

Registro manual: data, responsável, cliente, campanha, alteração,
motivo, resultado esperado, observações posteriores. A alteração em si
continua sendo feita no Meta Ads Manager. Avaliar depois quais alterações
a API permite detectar automaticamente — não prometer rastreamento
automático sem validar disponibilidade do dado.

## 10. Bloqueios

- Não existe app Meta for Developers configurado → nenhuma chamada real
  à API nesta sessão.
- Mapeamento de campos/`action_types` precisa ser validado contra a
  versão vigente da API antes da implementação de leitura real.
