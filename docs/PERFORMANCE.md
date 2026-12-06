# Qarvon OS — Performance, diagnóstico e operação

Documento consolidado da auditoria de performance (fases 1 a 4).
Complementa `docs/PROGRESS.md` (histórico cronológico por fase) com uma
visão de referência: o que foi medido, o que foi corrigido, o que ainda
é hipótese, como diagnosticar a VPS real e como decidir sobre
capacidade. Atualize este documento, não o duplique, em futuras fases.

## 1. Como ler este documento

- **Gargalo comprovado**: medido com evidência real (EXPLAIN, PostgREST
  real, ou leitura direta do código confirmando o comportamento).
- **Hipótese não confirmada**: identificado por leitura de código/
  arquitetura, mas sem medição end-to-end nesta sessão (exige o
  ambiente real ou uma ferramenta que esta sessão não tem).
- Nenhum valor nas seções 7–11 é uma medição de produção. Esta sessão
  nunca acessou a VPS, o banco de produção ou credenciais reais
  (CLAUDE.md §0, AGENTS.md §1).

## 2. Resumo do que mudou na fase 4

| Frente | O que foi corrigido | Risco antes | Risco depois |
|---|---|---|---|
| A — Meta Marketing | RPC `get_aggregated_metrics_for_entities` (SQL SUM/GROUP BY) substitui a leitura de linhas cruas | até 9.180 linhas por chamada (27 anúncios × 365 dias), truncáveis pelo PostgREST | no máximo 1 linha por entidade pedida (≤ algumas centenas) |
| A — Financeiro | `count: "exact"` + `assertRowsNotTruncated` em 8 funções de indicador sem paginação | indicador podia somar dados truncados silenciosamente | falha alta e explícita se truncado (defesa, não elimina a causa) |
| B — Infra | `SUPABASE_INTERNAL_URL` opcional para chamadas server-side | toda chamada server-side passa pelo domínio público (DNS/TLS/proxy), mesmo entre containers da mesma VPS | pode usar rede Docker interna quando configurada; nome do cookie de sessão protegido contra divergência |
| C — Observabilidade | `PERFORMANCE_LOGGING_ENABLED` + `measurePerf` | nenhuma medição de latência real disponível | medição opt-in, sem custo quando desligada |
| F — Jobs | `mapWithConcurrency` limita o job Meta Marketing a 2 contas simultâneas (configurável) | N contas pendentes disparavam N sincronizações 100% paralelas num host de 2 vCPUs | no máximo `META_MARKETING_SYNC_CONCURRENCY` (padrão 2) simultâneas |

Nenhuma dessas correções alterou RLS, autenticação, isolamento entre
organizações ou regime financeiro. Nenhuma migration já aplicada foi
alterada. Nenhum serviço novo foi adicionado.

## 3. Frente A — Integridade das consultas em lote (detalhe técnico)

### Meta Marketing

A fase 3 apenas **detectava** truncamento (`count: "exact"` + `AppError`
quando `data.length < count`), deixando o dashboard de tráfego pago
indisponível quando ocorresse. A fase 4 **elimina a causa**: a nova RPC
`get_aggregated_metrics_for_entities` (migration
`20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`)
agrega com `SUM()`/`GROUP BY` dentro do próprio Postgres, a partir de
`unnest(p_entity_ids)` com `LEFT JOIN` em `ad_metrics_daily` — o
resultado tem **no máximo 1 linha por entityId pedido**, nunca mais.

Validado com o ambiente descartável da fase 3 (Postgres + PostgREST
reais, `db-max-rows=1000`, usuário `authenticated`, não superusuário):

| | Antes (fase 2/3, linhas cruas) | Depois (fase 4, RPC) |
|---|---:|---:|
| Linhas retornadas (27 anúncios × 365 dias) | 9.855 | 27 |
| Tempo de execução SQL (`EXPLAIN ANALYZE`) | 42,78 ms | 23,58 ms |
| HTTP via PostgREST real, `db-max-rows=1000` | truncaria em 1.000 linhas (comprovado na fase 3) | `Content-Range: 0-26/*`, 27/27 linhas, `Content-Length: 5.533 bytes` |

A `SUM()` do Postgres ignora `NULL` e só retorna `NULL` se **todas** as
linhas do grupo forem `NULL` (ou não houver nenhuma) — reproduz
exatamente a regra de `sumAggregatedMetrics`
(`lib/meta-marketing/budget.ts`): métricas não aditivas (`reach`,
`frequency`) continuam fora da agregação (nunca somadas — não existem
na função nem nunca existiram nela); CTR/CPC/CPM/CPL/CPA/ROAS continuam
calculados a partir dos valores-base agregados em
`computeDerivedMetrics`, sem nenhuma mudança. A função é
`SECURITY INVOKER`: RLS de `ad_metrics_daily` continua se aplicando
normalmente, como se a consulta fosse feita diretamente pelo código
TypeScript.

### Financeiro e dashboards

Todo indicador financeiro sem paginação que soma linhas
(`getReceivedRevenue`, `getPaidExpenses`, `getPeriodFinancialRows`,
`getProjectedReceivables`, `getContractedFutureRevenue`,
`getOverdueReceivables`, `getOverduePayables`, `getCashBalance` — as 3
consultas, incluindo as duas sem limite inferior de data — e `getMrr`)
agora usa `count: "exact"` e `assertRowsNotTruncated`
(`lib/supabase/row-integrity.ts`). Diferente do Meta Marketing, **não**
foram convertidos para RPC: o volume de referência (1.000 lançamentos
financeiros no total da organização) não cresce multiplicativamente
como `entityIds × dias` — cresce linearmente com o volume real do
negócio — e não há evidência de `EXPLAIN`/HTTP real mostrando
truncamento nestas consultas. Converter DRE/rateio por categoria para
SQL puro exigiria reescrever a lógica de classificação por
`receivable_category_splits` (fora do escopo desta fase, sem benefício
demonstrado). A defesa atual (falhar alto, nunca aproximar) é
proporcional ao risco medido.

`listReceivables`, `listPayables` e `listProductionTasks` permanecem
sem alteração: são **listagens** (exibidas como lista/Kanban na UI, não
indicadores agregados) — a distinção pedida pela frente A
("listagens podem paginar, indicadores não podem aceitar dados
incompletos") já estava correta nessas três funções antes desta fase;
paginação real é uma mudança de UI, fora do escopo "não implementar
funcionalidade nova".

## 4. Frente B — Comunicação interna Qarvon OS ↔ Supabase (detalhe técnico)

### O que foi auditado

Todas as instâncias de criação de cliente Supabase no código:

| Arquivo | Uso | URL antes | URL depois |
|---|---|---|---|
| `lib/supabase/server.ts` | Server Components, Server Actions (via `getTenantContext`/`getCurrentUser`) | `NEXT_PUBLIC_SUPABASE_URL` | `SUPABASE_INTERNAL_URL` ?? `NEXT_PUBLIC_SUPABASE_URL` |
| `lib/supabase/middleware.ts` | Middleware (`updateSession`, toda requisição) | `NEXT_PUBLIC_SUPABASE_URL` | idem |
| `lib/supabase/admin.ts` | Operações com service role (bootstrap, jobs) | `NEXT_PUBLIC_SUPABASE_URL` | idem |
| `lib/supabase/client.ts` | Navegador | `NEXT_PUBLIC_SUPABASE_URL` | **sem alteração** — sempre pública |

### Risco identificado e corrigido antes de qualquer troca de URL

O SDK (`@supabase/supabase-js`, `SupabaseClient.ts`) deriva o nome do
cookie de sessão por padrão como:

```
sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token
```

Se `server.ts`/`middleware.ts` passassem a usar uma URL interna (ex.:
`http://supabase_qarvon_kong:8000`) sem mais nada, o hostname mudaria e
o nome do cookie derivado mudaria — o servidor esperaria um cookie
diferente do que o navegador grava (sempre com a URL pública),
quebrando login/sessão **silenciosamente**, sem erro óbvio. Por isso
`lib/supabase/auth-cookie-name.ts` fixa o nome do cookie explicitamente
a partir de **sempre** `NEXT_PUBLIC_SUPABASE_URL` (nunca da interna), e
os três clientes (`client.ts`, `server.ts`, `middleware.ts`) recebem o
mesmo `cookieOptions.name` — concordam entre si independentemente de
qual URL o servidor usa de fato para a chamada HTTP.

### O que NÃO foi feito (hipótese não confirmada / bloqueado)

- **O hostname/porta reais do Kong da instalação Supabase Qarvon na
  rede Docker não são conhecidos por esta sessão.** `SUPABASE_INTERNAL_URL`
  existe no código mas não está configurada em nenhum lugar — sem
  efeito até o proprietário configurá-la no EasyPanel.
- Latência real público vs. interno: não medida (precisa da VPS real).
- Ver seção 7 para os comandos seguros que o proprietário pode rodar
  para descobrir o hostname correto e medir a diferença.

## 5. Frente C — Instrumentação (detalhe técnico)

`PERFORMANCE_LOGGING_ENABLED=true` ativa `measurePerf`
(`lib/observability/performance-logging.ts`) nos pontos já instrumentados:
`auth.getCurrentUser`, `finance.getPeriodFinancialRows`,
`meta_marketing.getAggregatedMetricsForEntities`. Cada medição imprime
uma linha `[perf] <correlationId> <label> <duração>ms[ FAILED]` em
`console.log` — já coletado pelo EasyPanel como log do container, sem
serviço novo.

**Como ativar/desativar em produção** (responsabilidade do
proprietário, CLAUDE.md §0): no EasyPanel, adicionar
`PERFORMANCE_LOGGING_ENABLED=true` às variáveis de ambiente do serviço
Qarvon OS, reiniciar o container, coletar os logs pelo tempo necessário,
depois remover a variável (ou definir `false`) e reiniciar novamente.
Não requer rebuild/deploy de código.

**Limitação deliberada**: não há `AsyncLocalStorage` correlacionando
automaticamente todas as medições de uma mesma requisição Next.js —
cada chamada a `measurePerf` tem seu próprio `correlationId` opcional.
Confirmar se `getCurrentUser`/`getPeriodFinancialRows` estão sendo
deduplicados por `cache()` do React **dentro de uma requisição real**
exige rodar a aplicação (local ou hospedada) com a variável ativada e
observar quantas linhas `[perf] ... auth.getCurrentUser` aparecem por
carregamento de página — isto não foi testado nesta sessão (Vitest fora
do contexto de renderização do Next.js não prova deduplicação real,
como a fase 3 já havia registrado).

## 6. Frentes D/E — Dashboard, frontend e navegação (auditoria de código, sem alteração)

### Achado confirmado: dashboard gerencial é client-fetched, não streamed

`app/(app)/dashboard/managerial-dashboard.tsx` é `"use client"` e busca
os dados via `useEffect` → Server Action (`getManagerialDashboardAction`)
**depois** da hidratação — não há Server Component buscando os dados
durante o SSR, não há `Suspense`/`loading.tsx` por rota (confirmado:
**zero** arquivos `loading.tsx` em todo `app/`). Isso significa que
cada troca de período/navegação para o dashboard é: carregar o shell →
hidratar JS → disparar a Server Action → aguardar a resposta completa →
só então renderizar os indicadores. Nenhuma seção carrega
independentemente da outra.

Isto é uma **hipótese de impacto, não um gargalo comprovado end-to-end**:
o padrão está confirmado por leitura de código; o tempo real que esse
waterfall adiciona (hidratação + round-trip) só pode ser medido com
`PERFORMANCE_LOGGING_ENABLED=true` na aplicação hospedada ou com o
DevTools do navegador na aplicação real (seção 7). Reescrever o
dashboard para Server Component com `Suspense` por seção seria uma
mudança de arquitetura visível ao usuário — fora do escopo desta fase
("não reescrever o frontend" sem evidência de que é o gargalo
dominante). Recomendação: medir primeiro (seção 7, "Aplicação"), decidir
depois.

### Prefetch do menu lateral

Nenhum componente usa a prop `prefetch` explicitamente — o
comportamento é o padrão do `next/link`. Como toda rota do app é
dinâmica (`ƒ` no build, nenhuma estática) e não há `loading.tsx`, o
prefetch automático do Next.js para essas rotas não teria uma casca
estática para prefetch — mas isso não foi confirmado observando tráfego
de rede real (precisa do DevTools na aplicação real, não apenas leitura
de código). **Hipótese não confirmada**: não desabilitado, não
alterado, consistente com a instrução de não desabilitar prefetch sem
evidência.

### Não auditado nesta fase por falta de ambiente de medição real

Bundle JavaScript por rota, dependências pesadas, hidratação medida,
renderizações desnecessárias, bibliotecas client-side globais — exigem
`next build` com análise de bundle (`@next/bundle-analyzer`, não
instalado — CLAUDE.md "não instalar biblioteca para resolver problema
trivial" sem necessidade demonstrada) ou medição na aplicação real.
Ficam como pendência explícita (seção 11).

## 7. Frente F — Meta, Google e jobs (detalhe técnico)

### Corrigido

Concorrência do job de sincronização Meta Marketing — ver seção 2 e o
commit da frente F. `sync_log_one_running_per_ad_account` (já existente
desde antes desta fase) continua sendo a proteção real contra duas
execuções da MESMA conta se sobrepondo; `mapWithConcurrency` resolve o
problema adjacente (muitas contas DIFERENTES ao mesmo tempo).

### Auditado, sem evidência de problema

- Jobs financeiro e produção (diários, 06h/06h05 conforme configurado
  pelo proprietário no agendador externo — o servidor usa UTC; o fuso
  horário real do agendamento não foi confirmado por esta sessão) rodam
  sequencialmente por natureza (processam
  UMA organização por vez, sem `Promise.all` sobre múltiplas
  organizações) — não apresentam o mesmo risco de concorrência que o
  Meta Marketing apresentava.
- Importação histórica de 365 dias: já processa em chunks com retomada
  (fase anterior corrigiu "falso-sucesso em importação histórica",
  commit `0e27c4a`) — não teve working novo necessário nesta fase.

### Hipótese não confirmada (precisa da aplicação real)

Bloqueio do event loop do Node durante upserts de grande volume
(centenas de linhas de `ad_metrics_daily` por conta por sincronização):
não medido. `PERFORMANCE_LOGGING_ENABLED` ativado durante uma
sincronização real, comparado com a navegação de usuários no mesmo
intervalo, é o teste mais direto (seção 7 abaixo tem os comandos).

## 8. Frente G — Matriz de dependências dos serviços Supabase Qarvon

Baseada em busca no código por uso real (não suposição) de cada serviço
pelo Qarvon OS:

| Serviço | Usado pelo Qarvon OS? | Como | Pode reduzir consumo? |
|---|---|---|---|
| **Kong** | Sim — essencial | Gateway de toda chamada PostgREST/Auth (via `NEXT_PUBLIC_SUPABASE_URL`/`SUPABASE_INTERNAL_URL`) | Não — é o ponto de entrada de tudo |
| **PostgreSQL** | Sim — essencial | Todos os dados da aplicação, RLS, RPCs | Não — é o banco da aplicação |
| **Auth** | Sim — essencial | `auth.getUser()`, sessão, login (todo Server Component via `getCurrentUser`) | Não |
| **PostgREST** | Sim — essencial | Toda consulta `.from()/.rpc()` do código | Não |
| **Studio** | Administrativo | Usado só pelo proprietário/equipe para inspecionar o banco manualmente — nenhum código do Qarvon OS depende dele | Sim, candidato a só rodar sob demanda (ex.: parar o container quando não estiver em uso), **mediante confirmação do proprietário** de que não há automação própria dependendo dele |
| **Analytics (Logflare)** | Não usado diretamente pelo código | Infraestrutura interna do stack Supabase (logs dos outros serviços) | Depende de uso administrativo real — o proprietário confirma se consulta esses logs; não desativar sem essa confirmação |
| **Vector** | Não usado diretamente pelo código | Coleta logs para o Analytics | Mesma observação do Analytics — dependência interna, não do Qarvon OS |
| **postgres-meta** | Administrativo | Usado só pelo Studio para introspecção de schema — **não confundir com a integração Meta Marketing** (módulo próprio do Qarvon OS, sem relação) | Mesma observação do Studio |
| **Storage** | **Não usado** — confirmado por busca (`grep`) no código: nenhuma chamada a `.storage.from()` em nenhum lugar | — | Candidato a redução de consumo, **mediante confirmação do proprietário** de que nenhum arquivo foi enviado manualmente via Studio/API fora do código (ex.: anexos de contrato) — esta sessão só confirma que o CÓDIGO não usa, não que o BUCKET esteja vazio |
| **Imgproxy** | Não usado (depende do Storage, que não é usado) | — | Mesma observação do Storage |
| **Realtime** | **Não usado** — confirmado por busca: nenhum `.channel()`/subscription em nenhum lugar | — | Candidato a redução de consumo |
| **Supavisor** | Sim — usado implicitamente (pooler de conexões do Postgres) | Todo acesso ao Postgres passa por ele (arquitetura padrão self-hosted) | Não |
| **Edge Functions** | Não usado — nenhuma function implantada pelo Qarvon OS (todas as regras de negócio vivem em Server Actions/RPCs do próprio Next.js) | — | Não aplicável (nada para desativar) |

**Conclusão**: Auth, PostgREST, Kong, PostgreSQL e Supavisor são
estritamente necessários. Storage, Realtime e Edge Functions não têm
NENHUM uso pelo código do Qarvon OS hoje — mas "não usado pelo código"
não é o mesmo que "seguro desativar": Storage pode ter arquivos
carregados manualmente fora do fluxo do app, e desativar qualquer
serviço requer confirmação explícita do proprietário (instrução
explícita desta fase: não desativar nenhum serviço). Studio/
postgres-meta/Analytics/Vector são administrativos — reduzir seu
consumo (ex.: não deixá-los sempre ativos) é uma decisão operacional do
proprietário, não uma ação de código.

### Sobre Plane, n8n, stoic_engelbart e a segunda instalação Supabase (Santtorini)

Fora do alcance deste código-fonte (são serviços de outros produtos na
mesma VPS) — nenhuma recomendação de fusão/desativação é feita aqui. O
Qarvon OS tem funcionalidades próprias de produção/gestão (CRM, Agenda,
Produção), mas isso não permite concluir que o Plane esteja redundante
sem o proprietário confirmar o uso real das duas ferramentas pela
equipe. `stoic_engelbart`: nome genérico de container Docker sem
indicação de finalidade no código deste repositório — o proprietário
precisa identificá-lo manualmente (comando sugerido na seção 7).

## 9. Avaliação de capacidade (cenários)

Baseada nos dados fornecidos pelo proprietário (2 vCPUs, 7,8 GiB RAM,
~4,8 GiB em uso, swap 3,5/4 GiB, load average 5,30/2,87/2,17, ~48
containers) e nos achados de código desta auditoria. **Nenhum preço ou
percentual de ganho é inventado** — os itens abaixo são qualitativos,
por falta de medição end-to-end real.

| Cenário | Benefícios esperados | Limitações | Impacto em concorrência | Impacto em memória | Complexidade | Riscos | Evidência necessária antes de decidir |
|---|---|---|---|---|---|---|---|
| **A — manter 2 vCPU/8GB, só otimizações de código** | Zero custo adicional; todas as correções desta fase (A–F) já reduzem trabalho por requisição/job | Não resolve pressão de outros ~48 containers compartilhando o mesmo host | O limite de 2 vCPUs continua sendo compartilhado por tudo na VPS, não só pelo Qarvon OS | Sem mudança | Nenhuma (já aplicado) | Pode não ser suficiente se o gargalo for de outros serviços na mesma VPS, não do Qarvon OS | Medir CPU/load/swap com `PERFORMANCE_LOGGING_ENABLED` ativo durante uso normal (seção 7) antes de concluir que optimizações bastam |
| **B — 4 vCPU/8GB** | Mais paralelismo real (ex.: job Meta Marketing com concorrência maior, builds mais rápidos) | RAM inalterada — se a pressão for de memória (swap em 3,5/4 GiB já é alta), CPU extra não resolve | Melhora — mais núcleos para os ~48 containers | Sem mudança — swap pode continuar alta | Baixa (resize de VM, sem mudança de arquitetura) | Custo maior sem resolver a causa se o gargalo real for RAM | Confirmar se o gargalo é CPU (load average alto, CPU wait) e não memória, com os comandos da seção 7 |
| **C — 4 vCPU/16GB** | Resolve CPU e RAM ao mesmo tempo — reduz a dependência de swap (3,5 GiB em uso hoje) | Maior custo que B | Melhora | Melhora — menos pressão de swap, potencialmente menos I/O de disco por swap-in/out | Baixa (resize de VM) | Nenhum risco técnico relevante identificado — principal é custo | Mesma evidência de B, mais confirmar que RAM (não só CPU) é parte do gargalo |
| **D — separar Qarvon OS + seu Supabase em outra VPS** | Isola o Qarvon OS da pressão dos ~46 outros containers (duas instalações Supabase, Plane, n8n, ERPs); permite dimensionar exatamente para a carga real do Qarvon OS | Maior complexidade operacional (duas VPS, dois pontos de backup/monitoramento); SUPABASE_INTERNAL_URL desta fase só ajuda DENTRO da mesma rede Docker — migrar para outra VPS exigiria reavaliar essa variável | Melhora mais que B/C (sem concorrência com outros produtos) | Melhora mais que B/C | Alta (nova VPS, migração de dados, DNS, backups, janela de corte) | Migração de produção é sempre arriscada; exige plano de rollback | Medir quanto da pressão de CPU/RAM/swap reportada é causada por OUTROS containers (Santtorini, Plane, n8n) vs. pelo Qarvon OS/seu Supabase — sem isso, não há como saber se isolar resolveria algo |

**Gargalo predominante**: não identificável com confiança sem medição
real — os dados fornecidos (load average > 2, swap em 87,5% de uso)
sugerem pressão de CPU e memória, mas como ~48 containers compartilham
o host, não há como atribuir essa pressão ao Qarvon OS especificamente
sem os comandos da seção 7 (`docker stats` sustentado, `pidstat`,
PSI). **Não recomendamos nenhum upgrade apenas pela swap estar
ocupada** — pode ser memória alocada por outros serviços (Santtorini,
Plane, n8n) e nunca liberada, não necessariamente paginação ativa agora.

## 10. Diagnóstico manual da VPS (comandos seguros, somente leitura)

Todos os comandos abaixo são exclusivamente de leitura. Nenhum deles
reinicia serviços, altera configuração, limpa swap, faz `docker prune`
ou expõe secrets (`docker inspect` completo e `printenv` foram
deliberadamente excluídos, como pedido). Rode-os via SSH, copie a saída
de volta para a próxima sessão de diagnóstico.

### CPU e memória (pelo menos 60 segundos de amostra)

```bash
vmstat 1 60
```

```bash
mpstat -P ALL 1 60
```

```bash
top -b -n 1 -o %CPU | head -20
```

```bash
top -b -n 1 -o %MEM | head -20
```

```bash
cat /proc/pressure/cpu /proc/pressure/memory /proc/pressure/io 2>/dev/null || echo "PSI não disponível neste kernel"
```

```bash
free -h
```

```bash
vmstat -s | grep -i swap
```

### Docker

```bash
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"
```

```bash
for i in 1 2 3 4 5 6; do docker stats --no-stream --format "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}" ; sleep 10; done
```

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.RunningFor}}" | grep -i restart
```

```bash
docker events --since 24h --filter event=oom 2>/dev/null
```

```bash
docker network ls
```

```bash
docker network inspect <nome-da-rede-do-supabase-qarvon> --format '{{range .Containers}}{{.Name}} {{end}}'
```

```bash
docker inspect stoic_engelbart --format '{{.Config.Image}} :: {{.Config.Labels}}'
```

### Armazenamento

```bash
df -h
```

```bash
iostat -x 1 10
```

```bash
du -sh /var/lib/docker/containers/*/\*-json.log 2>/dev/null | sort -rh | head -10
```

```bash
docker system df
```

### Rede

```bash
curl -o /dev/null -s -w 'dns:%{time_namelookup} connect:%{time_connect} tls:%{time_appconnect} ttfb:%{time_starttransfer} total:%{time_total}\n' https://<url-publica-do-qarvon-os>/api/health
```

```bash
# Depois de confirmar o hostname interno correto (rede Docker):
docker exec <container-do-qarvon-os> curl -o /dev/null -s -w 'dns:%{time_namelookup} connect:%{time_connect} ttfb:%{time_starttransfer} total:%{time_total}\n' http://<hostname-interno-do-kong>:8000/
```

```bash
docker exec <container-do-qarvon-os> getent hosts <hostname-interno-do-kong>
```

```bash
docker exec <container-do-qarvon-os> nc -vz <hostname-interno-do-kong> 8000
```

### Aplicação (correlacionar com os comandos acima, mesma janela de tempo)

1. Ativar `PERFORMANCE_LOGGING_ENABLED=true` no EasyPanel, reiniciar o
   container Qarvon OS.
2. Navegar normalmente pela aplicação enquanto roda
   `docker stats --no-stream` em intervalos (comando acima) e observa os
   logs `[perf]` do container.
3. Repetir durante a execução do job Meta Marketing (próxima execução
   horária) e durante uma importação histórica manual, se possível.
4. Comparar os tempos `[perf]` e o `docker stats` entre um período de
   baixa navegação (madrugada) e um de alta (horário comercial).
5. Desativar `PERFORMANCE_LOGGING_ENABLED` ao final.

## 11. Variáveis de ambiente novas

| Variável | Obrigatória? | Valor esperado | Efeito |
|---|---|---|---|
| `SUPABASE_INTERNAL_URL` | Não (opcional) | URL do gateway Kong da instalação Supabase Qarvon pela rede Docker interna, ex. `http://<hostname-interno>:8000` — **o proprietário confirma o hostname/porta reais antes de configurar** (seção 10, comandos de rede) | Chamadas server-side (Server Components, Server Actions, middleware, admin client) passam a usar esta URL em vez da pública. Ausente: comportamento atual preservado |
| `PERFORMANCE_LOGGING_ENABLED` | Não (opcional) | `true` para ativar, qualquer outro valor/ausente = desativado | Ativa `measurePerf` nos pontos instrumentados (seção 5). Nunca registra dados sensíveis |
| `META_MARKETING_SYNC_CONCURRENCY` | Não (opcional) | Número inteiro positivo, padrão `2` se ausente/inválido | Limite de contas de anúncio sincronizadas simultaneamente pelo job horário |

Nenhuma variável existente foi removida ou teve seu comportamento
alterado quando ausente.

## 12. Migrations pendentes de aplicação em produção (ordem)

1. `20261210090000_add_production_tasks_date_overlay_indexes.sql` (fase 2,
   revalidada com evidência real na fase 3 — índices de agenda).
2. `20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`
   (fase 4 — RPC de agregação do tráfego pago).

Aplicar nesta ordem (cronológica); não há dependência funcional entre
as duas, mas a ordem cronológica evita qualquer ambiguidade de estado
intermediário. Nenhuma migration anterior a estas duas está pendente.

## 13. Plano de validação em produção (responsabilidade do proprietário)

1. Aplicar as duas migrations pendentes (seção 12) manualmente no
   Supabase self-hosted.
2. Confirmar que `get_aggregated_metrics_for_entities` foi criada
   (`\df get_aggregated_metrics_for_entities` no `psql`, ou via Studio).
3. Testar o dashboard de tráfego pago de um cliente com histórico
   extenso (muitos anúncios, período de 365 dias) e confirmar que os
   indicadores continuam corretos (comparar com os valores antes da
   fase 4, que deveriam ser idênticos — a agregação é matematicamente
   equivalente).
4. Ativar `PERFORMANCE_LOGGING_ENABLED=true` temporariamente (seção 10,
   "Aplicação") e confirmar que `meta_marketing.getAggregatedMetricsForEntities`
   aparece nos logs com duração sensivelmente menor que antes (não é
   possível comparar exatamente sem a medição "antes" na mesma
   aplicação — a fase 3 mediu isso só no ambiente descartável).
5. Opcional, só se o proprietário já souber o hostname interno correto
   do Kong: configurar `SUPABASE_INTERNAL_URL` em um ambiente de teste/
   staging primeiro (se existir) antes de produção, confirmando login/
   sessão continuam funcionando normalmente (o risco de cookie já foi
   corrigido no código, mas validar na prática antes de produção é
   prudente).
6. Confirmar no EasyPanel que o job de sincronização Meta Marketing
   continua executando com sucesso após o deploy (checar `sync_log`
   das próximas execuções horárias).
7. Não declarar nenhuma correção desta fase "validada" até os passos
   acima serem confirmados na aplicação hospedada (CLAUDE.md/AGENTS.md).

## 14. Limitações e pendências reais

- `SUPABASE_INTERNAL_URL` não configurada em lugar nenhum — o código
  suporta, mas o hostname/porta reais do Kong na rede Docker não são
  conhecidos por esta sessão; o proprietário precisa descobri-los
  (seção 10) antes de configurar a variável.
- Nenhuma medição end-to-end real de latência de página (p50/p95) foi
  feita — só benchmarks de execução SQL isolada (ambiente descartável).
  A seção 10 ("Aplicação") é o caminho para obter isso na aplicação
  real.
- O waterfall client-fetched do dashboard gerencial (seção 6) é um
  achado de leitura de código, não um gargalo medido end-to-end.
- Bundle JavaScript por rota, hidratação, bibliotecas client-side
  pesadas: não auditados com ferramenta de análise de bundle nesta
  fase (nenhuma instalada).
- Bloqueio do event loop durante sincronizações Meta Marketing de
  grande volume: hipótese não confirmada, sem medição real.
- Matriz de dependências Supabase (seção 8): confirma uso pelo CÓDIGO,
  não confirma se buckets do Storage têm arquivos carregados
  manualmente fora do fluxo do app — o proprietário precisa confirmar
  isso antes de qualquer decisão sobre o Storage.
- Avaliação de capacidade (seção 9) é qualitativa, sem dados de
  produção suficientes para recomendar um cenário específico — os
  comandos da seção 10 são o pré-requisito para uma decisão.
- `stoic_engelbart` e a real necessidade contínua do Plane: fora do
  alcance deste código-fonte, aguardando confirmação do proprietário.
