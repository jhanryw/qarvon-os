# Motor de Inteligência e Notificações — Auditoria e plano

Data: 28/12/2026. Base: leitura do código e das migrations no working tree (inclui alterações não commitadas). Nada foi alterado em código ou banco. `npm run test`: 1060 passaram, 41 pulados.

**Não verificado:** estado do banco de produção, configuração dos cron jobs no EasyPanel, permissões do app Meta e respostas reais da Marketing API.

---

## 0. O que mais pesa na decisão

1. **A base de push existe e é boa.** O que falta é o motor: ocorrências, recorrência diária, recuperação e configuração por cliente.
2. **Hoje o push não entrega o que você descreveu:** o resumo diário é um só para a agência; um problema persistente não é reavisado; recuperação não avisa; e, por padrão, a tela bloqueada **esconde cliente e valores** (`hide_details = true`), e o título nunca leva o nome do cliente.
3. **Saldo pré-pago não vem pela API documentada.** `balance` é valor a pagar. Autonomia depende de você registrar saldo/recarga (já implementado).
4. **A sincronização atual não escala para monitorar de hora em hora 100 clientes:** são no mínimo ~26 requisições por conta por execução (28 dias de revisão de atribuição). É preciso separar sync rápido de sync completo.
5. **Antes de tudo:** confirmar que as migrations `20270116*` estão aplicadas (`supabase/maintenance/17_diagnostico_pendentes_lancamento.sql`). O worker, o outbox e o push comercial dependem delas.

---

## 1. O que já existe e será reaproveitado

| Área | Existe | Onde |
|---|---|---|
| Web Push | VAPID, inscrições por aparelho, revogação em 404/410, reserva atômica, 5 tentativas com espera crescente, validade de 24 h | `lib/notifications/{push,job}.ts` |
| Service worker / PWA | Instalável, clique abre a URL do aviso, badge; cada aviso tem `tag` própria (não agrupa) | `public/sw.js` |
| Central | `/notificacoes`: filtros, lida, reconhecer, adiar 24 h, arquivar | `app/(app)/notificacoes` |
| Preferências por pessoa | Categorias, privacidade, silêncio | `notification_preferences` |
| Idempotência | `unique (profile_id, dedupe_key)`, `unique (notification_id, subscription_id)` | migrations `20261231*`, `20270116*` |
| Outbox transacional | Lead de formulário e reserva pública | `notification_outbox` |
| Worker interno | A cada 60 s no processo do app | `lib/background-worker.ts` |
| Jobs | Autenticados, exclusão mútua, histórico em `job_runs` | `lib/jobs/run.ts` |
| Sync Meta | Retomável, com reserva, retentativa e classificação de erro | `lib/meta-marketing/sync*.ts` |
| Métricas diárias | Conta, campanha, conjunto e anúncio: gasto, impressões, cliques, alcance, frequência, leads, conversas, compras, valor, carrinho | `ad_metrics_daily` |
| Classificação de resultado | Por meta de otimização do conjunto; objetivos nunca somados | `lib/meta-marketing/results.ts` |
| Performance | Janelas ontem/7/30/mês contra período anterior, meta e mercado; modelos por cliente | `lib/performance/*` |
| Alertas com resolução | Falha de sync, ritmo de verba, desempenho crítico, gasto sem resultado, saldo | `meta_marketing_alerts` |
| Saldo | Faixas 3/2/1 dia/esgotada, média 7 dias, rearme por recarga, origem do dado | `lib/ad-budget/*` |
| Relatório | Gerador com comparação e formatação para texto | `lib/meta-marketing/report-builder/*` |

## 2. O que falta

- Catálogo de tipos; configuração global e por cliente; aba Notificações no cliente.
- Ocorrências com abertura, persistência diária, recuperação e modo simulação.
- Relatório diário **por cliente** e versão para WhatsApp.
- Detectores: variação de custo/volume/CTR/CPM/CPC/ROAS com 4 referências (hoje há 2, sem CTR/CPM/CPC, e a comparação é anulada abaixo da amostra mínima, o que contraria a sua regra).
- Histórico de status de campanha/anúncio (hoje só o atual).
- Criativos: identificação do criativo, motivo de reprovação.
- Customer Success e contratos: nada de notificação.
- CRM: **leads que entram pela API de integração (LP) ou são criados à mão não geram push** (o gatilho é só de `form_sessions`); reunião interna não gera push; não há lembretes nem follow-up.

## 3 e 4. Viabilidade

Legenda: ✅ viável com os dados atuais · 🟡 exige ampliar a coleta ou tem ressalva · ❌ sem dado confiável.

### Relatório diário
| Item | | Observação |
|---|---|---|
| Investido, conversas, leads, compras e custos, ROAS, CPC, comparações | ✅ | Por tipo de resultado e moeda |
| CTR | 🟡 | `clicks` é o total de cliques, não cliques no link. Decidir qual usar (link exige novo campo e reimportação) |
| Saldo e autonomia | 🟡 | Só com leitura/recarga registrada ou limite de gastos |
| Meta | ✅ | `performance_profiles.goal_cost/goal_roas` |
| Vendas/faturamento do cliente | ❌ | Não há CRM dos clientes. Exceção possível: Santtorini (`external_kpi_snapshots`) |
| "Compreensível no push" | 🟡 | O sistema corta em 300 caracteres e o celular mostra poucas linhas. Proposta: 3 a 4 linhas essenciais no push, completo na página do aviso com botão copiar |

### Desempenho
Todos os alertas de variação: ✅. Base zero → "de 0 para N", sem percentual; dado ausente ou sync desatualizado → não avalia nem resolve. Só dias completos; o dia corrente não entra em comparação.
Sem volume mínimo (sua regra): 1 → 2 conversas é +100% e gerará aviso. Os valores absolutos vão no texto.
"Ativa sem consumir orçamento": 🟡 faltam início/fim e orçamento de campanha/conjunto para não acusar campanha encerrada ou agendada.

### Saldo e orçamento
| Item | | Observação |
|---|---|---|
| 3/2/1 dia, esgotado | 🟡 | Já implementado; depende de saldo registrado |
| Recarga identificada | 🟡 | Hoje só a manual. A confirmar: eventos de cobrança no log de atividades da conta |
| Projeção acima/abaixo do orçamento mensal | ✅ | Já existe sobre `budget_periods`; falta orçamento mensal recorrente por cliente |
| Orçamento atingido | ✅ | Hoje avisa em 90%; adicionar 100% |
| Saldo lido automaticamente | ❓ | `funding_source_details` pode trazer o saldo em texto em contas pré-pagas, mas não é documentado. Só usar depois de testar em contas reais |

### Problemas técnicos
| Item | | Como |
|---|---|---|
| Conta bloqueada / pagamento pendente | ✅ | `account_status` (2, 3, 9), já coletado junto da verba |
| Anúncio reprovado / aprovado | 🟡 | `effective_status` indica; o motivo exige novo campo. "Aprovado" exige histórico |
| Campanha interrompida inesperadamente | 🟡 | Distingue reprovação/problema de pausa. Saber **quem** pausou exige o log de atividades |
| Falha de sync / token inválido / integração desconectada | ✅ | Erro classificado no sync (token = erro 190); Google: `last_auth_error_at`. Validade futura do token não é guardada |
| Formulários e CAPI | ✅ | `form_meta_events`, `conversion_events`. **Só da Qarvon**: formulários não pertencem a clientes |
| Ativa sem entrega | 🟡 | Mesma ressalva de datas/orçamento |
| Rastreamento | 🟡 | Só heurística (gasto e cliques sem nenhum evento onde antes havia) |

Risco a confirmar: as listagens padrão da Meta não devolvem itens arquivados/excluídos, então um item arquivado pode continuar `ACTIVE` no OS. Precisa ser tratado antes de qualquer alerta de "ativa sem entrega".

### Criativos
Fadiga, acima/abaixo da média, gasto sem resultado, frequência + queda, teste com dados suficientes, oportunidade de escala: ✅ (heurísticas sobre métricas por anúncio; precisam de critérios que você aprove).
Novo criativo × duplicação e "30 dias sem testar": 🟡 é obrigatório coletar `creative_id` e hash de imagem/vídeo.
Frequência em vários dias não é somável: usar a diária ou buscar o agregado.

### Customer Success
Cadência (14 dias a cada 2 dias; depois semanal) e mensagens por variação: ✅ (`clients.relationship_started_at`; preencher para todos).
"Muitos leads, poucas vendas" e "cliente sem retorno": ❌ não há dado confiável.

### CRM e contratos
Novos leads, reuniões, 24 h/1 h/15 min, reagendamento, follow-up (`leads.next_action_at`), vencimento e renovação (`contracts.ends_at`, `auto_renew`): ✅.
Alterações feitas direto no Google Calendar: ❌ (o OS não as lê de volta).

## 5. O que será modificado

**Código existente:** `lib/notifications/{engine,job,outbox,actions}.ts`, `lib/background-worker.ts`, `app/api/jobs/meta-marketing-sync/route.ts`, `lib/meta-marketing/{client,normalize,sync,sync-plan}.ts`, `lib/performance/load.ts`, `lib/ad-budget/job.ts`, `app/(app)/notificacoes/page.tsx`, `app/(app)/clientes/[id]/page.tsx`, `lib/auth/permissions.ts`, `types/database.ts`.

**Novo:** `lib/intelligence/` (catálogo, configuração, ocorrências, um arquivo por família de detector, templates), aba Notificações do cliente, página de configuração global, página de detalhe do aviso.

**Tabelas existentes:** `notifications` (novos tópicos, `client_id`, `occurrence_id`), `notification_preferences`, `notification_outbox` (novos tipos), e nas etapas 3/4 `campaigns`, `ad_sets`, `ads`.

## 6. Arquitetura

```
sync Meta / CRM / contratos  →  detectores puros (dados em lote + configuração efetiva)
   →  reconciliador de ocorrências (abre · mantém · resolve)
   →  notifications  →  push_deliveries  →  envio (já existe)
```

- **Catálogo em código** (tipo, família, padrões, template, destino). Sem tabela de catálogo nem construtor de regras.
- **Configuração** em cascata: padrão do código → global da agência → cliente. JSON validado com Zod; campo ausente herda.
- **Ocorrência:** `organization_id, client_id, type, subject, status, simulated, first/last_detected_at, resolved_at, last_notified_on, data`. Única aberta por (cliente, tipo, assunto).
- **Uma ocorrência por assunto:** as 4 referências de comparação viram motivos da mesma ocorrência (ex.: "custo por lead subiu, tipo conversa X"), não 4 pushes.
- **Recorrência:** push ao abrir; depois um por dia enquanto aberta (`occ:{id}:{data}`); um ao resolver. Dado desatualizado congela o estado.
- **Pontuais** (lead, reunião, recarga, aprovação): sem persistência, usam o outbox.
- **`meta_marketing_alerts` permanece** para Cockpit e telas; o motor não duplica a regra, consome o resultado dos cálculos existentes.
- **Isolamento:** RLS por organização; escrita só por service role; aviso continua visível só ao dono.
- Sem LLM.

## 7. Impacto em cron, banco e Meta

**Cron:** nenhum novo obrigatório. O motor roda no worker (60 s, o que atende lembretes de 15 min) e depois de cada sync, com trava no banco. Conferir no EasyPanel se o job da Meta está agendado e se `BACKGROUND_WORKER` não está `off`.

**Meta (mínimo calculado pelo código, sem paginação extra):**

| Cenário | Por conta/dia | 50 contas | 100 contas |
|---|---|---|---|
| Hoje, completo de hora em hora (26 × 24) | 624 | 31 mil | 62 mil |
| Proposta: 1 completo + 23 rápidos (hoje e ontem, ~8) | ~210 | 10,5 mil | 21 mil |

- A cada 15 min: apenas status das contas numa única listagem (`/me/adaccounts`, 100 por página), ~96–192 chamadas/dia no total. Reprovação de anúncio: até 1 h.
- Monitoramento horário: viável com o sync em dois níveis. Os limites reais dependem do nível de acesso do app na Meta, que não verifiquei.
- Capacidade: com concorrência 2, um ciclo completo de 100 contas tende a passar de 15 min (estimativa de 1–2 s por chamada, a medir).

**Banco:** ocorrências e avisos crescem pouco. Atenção em dois pontos: (a) 50 clientes × 2 destinatários geram pelo menos 3 mil avisos/mês só de relatório → definir retenção; (b) `loadInput` carrega 62 dias de métricas em memória e há consultas por conta/cliente (`sync_log`, alertas) → na etapa 2, agregação em SQL.

## 8 e 10. Plano e migrations

Nenhuma será executada por mim; cada uma vem com rollback e diagnóstico.

| Etapa | Entrega | Migration | Tamanho |
|---|---|---|---|
| 1 | Catálogo, configurações global/cliente, ocorrências, simulação, aba no cliente; push de lead via API/manual | `notification_settings`, `client_notification_settings`, `notification_occurrences`, colunas em `notifications` e preferências | G |
| 2 | Relatório diário por cliente + copiar para WhatsApp; detectores de desempenho e recuperação; agregação em lote | RPC de agregação diária | G |
| 3 | Saldo/orçamento no motor; problemas técnicos; sync rápido/completo; histórico de status | `meta_entity_status_history` (por gatilho), orçamento mensal, datas/orçamento em campanhas e conjuntos, tipo de sync | G |
| 4 | Criativos | `creative_id`/hash e motivo de reprovação em `ads` | M |
| 5 | Customer Success e mensagens prontas | nenhuma prevista (usa etapa 1) | M |
| 6 | Lembretes de reunião, follow-up, contratos | tipos novos no outbox; gatilho para compromisso interno | M |

Cada etapa termina com typecheck, lint, testes, build e a sua homologação na VPS antes da seguinte.

## 9. Testes e ativação gradual

- **Unitários (puros)** para detectores e reconciliador: vários eventos no mesmo cliente e em vários; execução repetida sem duplicar; persistência em dias seguidos; recuperação; pausadas; objetivos diferentes; divisão por zero; dado ausente/velho; falha de sync; recarga; herança de configuração; virada de dia em America/Fortaleza.
- **Banco** (`supabase/tests/database`): RLS entre organizações e usuários, unicidade de ocorrência aberta.
- **Envio:** inscrição expirada, falha e reenvio (há base em `push.integration.test.ts`).
- **Ativação:** cada tipo com `Desligado → Simulação → Ligado`. Simulação grava o que seria enviado, com contagem por cliente e tipo. Ao ligar, o que já está aberto vira linha de base **sem push**. Ligar primeiro 2 ou 3 clientes.

---

## Decisões aprovadas (28/12/2026)

1. Push com nome do cliente, acontecimento e valores, inclusive na tela bloqueada; preferência individual de privacidade preservada.
2. Avisos gerenciais novos só para ADMIN, com personalização futura.
3. Ativação sem disparo histórico: técnicos e saldo ainda ativos notificam; desempenho vira linha de base silenciosa e entra no acompanhamento diário se continuar relevante.
4. CTR de link é o diagnóstico principal; CTR geral e CPC continuam disponíveis; CPC de link coletado junto.
5. Consulta somente leitura na Meta autorizada (seção 11).
6. Sync rápido/completo aprovado; implementar só depois de medir limites e ciclos reais.
7. Intradiário: apresentar viabilidade antes (seção 12).
8. Saldo pré-pago: leitura automática só se confiável; senão, registro manual facilitado.
9. Leads de API, landing page e criação manual passam a notificar.
10. Estrutura de configurações e ocorrências (Etapa 1).

## 11. Investigação somente leitura na Meta (28/12/2026)

Feita pelo conector da Meta da sessão do Claude, que **não é o token do Qarvon OS**: o que o conector não expõe não significa que a API não entregue. Nenhuma alteração em contas.

| Ponto | Resultado |
|---|---|
| Contas | 29 visíveis; há conta fechada, desabilitada (com motivo em texto) e com pagamento pendente (`UNSETTLED`). O status de conta já é um sinal confiável |
| Saldo pré-pago | **Não verificado.** O conector não expõe `balance`, `is_prepay_account` nem `funding_source_details`. Mantém registro manual |
| Cobranças/recargas | O log de atividades traz `Account billed` com valor (centavos), moeda e `transaction_id`. Visto em 1 conta (3 eventos). São cobranças; **nenhum evento de recarga de saldo foi observado**. O filtro por categoria `account` devolveu vazio apesar de os eventos existirem: consultar sem categoria. Paginação por cursor, com páginas menores que o `limit` pedido |
| Quem pausou | ✅ O log traz autor, aplicativo, valor antigo e novo; mudanças da própria Meta vêm como autor "Meta" |
| Reprovação | O log mostra a passagem para `Not Approved`. O **motivo** não veio (a ferramenta de erros só traz problemas de entrega). Falta validar `ad_review_feedback` na API |
| `WITH_ISSUES` | Há anúncios `WITH_ISSUES` com `status = PAUSED`: só alertar quando o status configurado for `ACTIVE` |
| Ativa × entregando | Há campanha `ACTIVE` com entrega `pending` (agendada). `effective_status` sozinho não prova entrega: coletar início/fim e orçamento |
| Orçamento e datas | ✅ `daily_budget`, `lifetime_budget`, `start_time`, `stop_time` (campanha), `end_time` (conjunto) |
| Cliques no link | ✅ `inline_link_clicks`. Em 30 dias de uma conta: 609 cliques totais × 322 no link (quase metade). CTR de link = 322/38.365 = 0,84%; CPC de link = 993,66/322 = R$ 3,09, coerentes com a Meta. Calcular sempre a partir das somas, nunca média de percentuais |
| Criativos | `creative_id` disponível por anúncio. Em 200 anúncios de uma conta, nenhum `creative_id` se repetiu, mas 36 nomes sim. **Não está provado** como identificar duplicação; candidatos: `video_id`/hash de imagem. Validar com uma duplicação conhecida (Etapa 4) |
| Consumo da API | O conector não mostra os cabeçalhos de uso |

### Limites da API (documentação oficial)

Fontes: [rate limiting](https://developers.facebook.com/documentation/ads-commerce/marketing-api/overview/rate-limiting), [boas práticas de insights](https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights/best-practices).

- Cota por conta/hora de insights: `600` (nível de desenvolvimento) ou `190.000` (acesso completo) `+ 400 × anúncios ativos − 0,001 × erros`.
- Pontuação por conta: leitura = 1. Desenvolvimento: máximo 60, decaimento 300 s, bloqueio 300 s. Completo: 9.000, bloqueio 60 s.
- Uso informado em `x-business-use-case-usage` (percentuais e `estimated_time_to_regain_access`).
- Insights atualizam a cada 15 min e podem mudar até 28 dias. Relatório assíncrono pode levar até 1 h.
- A documentação lida não dá limite numérico de concorrência nem regra de paginação.

**O nível de acesso do app do Qarvon é desconhecido e é o que decide a viabilidade.** No nível de desenvolvimento, ~26 leituras por conta num ciclo cabem nos 60 pontos com pouca folga; retentativas e um segundo ciclo em menos de 5 min podem bloquear a conta.

Comportamento atual em falha (código): erro de limite é retentado com espera exponencial curta, **sem ler** `estimated_time_to_regain_access` e sem registrar os cabeçalhos de uso; timeout tem 1 nova tentativa; o sync é retomável.

### O que falta para validar antes do sync rápido/completo

1. Você informar o nível de acesso do app (painel de desenvolvedor da Meta).
2. Registrar no log os percentuais de uso por conta (sem token) e respeitar o tempo de espera informado.
3. Medir a duração real dos ciclos na produção (somente leitura):

```sql
select date_trunc('day', started_at) as dia, status, count(*) as execucoes,
       round(avg(extract(epoch from finished_at - started_at))) as media_s,
       round(max(extract(epoch from finished_at - started_at))) as max_s
from public.sync_log
where started_at > now() - interval '7 days'
group by 1, 2 order by 1, 2;
```

## 12. Monitoramento intradiário — viabilidade (não implementado)

**Como:** uma leitura por conta a cada hora com o acumulado de hoje; gravar o snapshot (conta, data, hora, gasto, impressões, cliques no link, resultados por tipo). Comparar o acumulado até a hora H com o mesmo horário dos 7 dias anteriores. Comparar com o dia fechado seria errado, porque o dia corrente está incompleto e as conversões chegam atrasadas.

**Custo adicional:**

| | 50 contas | 100 contas |
|---|---|---|
| Chamadas/dia (nível conta) | +1.200 | +2.400 |
| Sobre o sync proposto (10,5 mil / 21 mil) | ~+11% | ~+11% |
| Linhas em 35 dias de retenção | ~42 mil | ~84 mil |

Incluir campanha dobra as chamadas e multiplica as linhas pelo número de campanhas.

**Limitações:** precisa de ~7 dias de acúmulo antes do primeiro aviso; volumes baixos pela manhã oscilam muito (avaliar só custo e volume, a partir de um horário configurável); alcance e frequência não são somáveis.

**Recomendação:** fazer depois do sync rápido/completo (Etapa 3), com nível de acesso confirmado. No nível de desenvolvimento, não recomendo.
