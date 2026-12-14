# Masterplan 2027 — Backlog priorizado

**Estado em 2026-12-13:** B02–B08, B10–B13, B21 e B22 implementados no repositório (✅). Nada publicado ou aplicado em produção; aceite na VPS pendente.

Tamanho: P (até poucas horas), M, G. Cada item é uma entrega isolada, com migration própria quando houver schema.

## P0 — Segurança (antes de qualquer cockpit)

| ID | Item | Tam. | Critério de aceitação |
|---|---|---|---|
| B01 | ERP: conferir ERP-S1/S2/S3 e corrigir o que persistir | M–G | consultas do snapshot mostram RLS ligado e sem grants a `anon`; PDV, estoque e webhooks testados pelo proprietário |
| B02 ✅ | Qarvon: bloquear usuário inativo no RLS e no Auth (S1) | P | teste pgTAP: inativo lê 0 linhas e não escreve |
| B03 ✅ | Atualizar Next, zod, sharp, source-map-js (S2) | M | `npm audit --omit=dev` sem crítico/alto; typecheck, lint, testes, build; smoke na VPS |

## P1 — Números corretos

| ID | Item | Tam. | Critério de aceitação |
|---|---|---|---|
| B04 ✅ | Receita por categoria (Q1) | P | teste 100+50 = 150 |
| B05 ✅ | Vencidos pelo saldo em aberto e `< hoje` (Q2) | P | parcial 1000 pago 400 → 600; vence hoje → 0 |
| B06 ✅ | Caixa coerente com contas inativas (Q3) — definir regra (D6) | P | teste com conta inativa |
| B07 ✅ | MRR respeita vigência (Q4) | P | contrato encerrado não soma |
| B08 ✅ | Datas no timezone da organização (Q5) | M | teste às 22h de Brasília no último dia do mês |
| B09 | Atualizar `docs/METRICS.md` conforme o dicionário | P | cada métrica exibida tem definição igual ao código |

## P2 — Fundação

| ID | Item | Tam. | Critério de aceitação |
|---|---|---|---|
| B10 ✅ | `job_runs` + configurar agendador das 3 rotinas | M | 7 dias de execuções registradas na VPS |
| B11 ✅ | CI mínima (typecheck, lint, test) | P | falha bloqueia merge |
| B12 ✅ | Avaliar alertas de tráfego no job (Q6) | M | alerta surge sem abrir a página |
| B13 ✅ | Matriz de papéis para financeiro/contratos (S3, após D5) | M | `SALES` bloqueado no banco |

## P3 — Cockpit

| ID | Item | Tam. | Critério de aceitação |
|---|---|---|---|
| B14 | `cockpit_members`, `cockpit_snapshots` e coletor Qarvon | M | snapshot igual à tela do módulo para o mesmo período |
| B15 | `/cockpit`: visão geral e financeiro Qarvon, com estados | M | fonte indisponível nunca aparece como zero |
| B16 | ERP: API de snapshot v1 | M | sem segredo → 401; nenhum dado pessoal; totais batem com a DRE do ERP |
| B17 | Coleta e telas da Santtorini | M | ERP fora do ar → valores marcados `stale` |
| B18 | Central de alertas e thresholds | G | deduplicação, reconhecimento e adiamento testados |
| B19 | Sincronizações e briefing diário | M | job parado fica visível; briefing reproduzível |
| B20 | Comercial, tráfego, clientes, produção, operações | G | um dashboard por entrega, só com métricas do dicionário |

## Achados adicionais (auditoria de 2026-12-13)

Encontrados por leitura de código; só os marcados como corrigidos foram reproduzidos por teste.

| ID | Grav. | Achado | Evidência | Impacto |
|---|---|---|---|---|
| — | Alta | Pagamentos estornados contavam como recebido, pago e saldo | `lib/finance/metrics.ts` | **corrigido** |
| — | Alta | Após estorno, registrar o pagamento correto era recusado | `register_*_payment` (`20261209110000`) | **corrigido** na `20261213100000` |
| B21 ✅ | Alta | Santtorini como conta interna (D4): falta classificação em `clients` e exclusão em MRR, ativos, inadimplência, rentabilidade | schema `clients` | métricas distorcidas se cadastrada antes disso |
| B22 ✅ | Alta | Renovação começa em `ends_at` do contrato anterior e a geração compara por mês: antigo e novo, ambos `ACTIVE`, geram mensalidade no mesmo mês; no dia da virada o MRR soma os dois | `lib/contracts/mutations.ts` (renovação), `lib/finance/mutations.ts` (`generateReceivablesForOrganization`) | cobrança e receita em dobro |
| B23 ✅ | Média | Competência da geração mensal usa o mês do servidor, não o da organização | `lib/finance/mutations.ts` (`new Date()`) | no último dia à noite pode gerar o mês seguinte |
| B24 | Média | "Receita prevista" soma o valor integral de título parcialmente pago | `getProjectedReceivables` | conta o já recebido; exige ajustar `METRICS.md` §28.1 |
| B25 | Média | Dois MRRs: contratos (financeiro) e `client_services` (comercial) | `lib/crm-dashboard/queries.ts` (`contractedMrr`) | telas divergentes |
| B26 | Média | Sem proteção contra truncamento: listas de recebíveis/pagáveis e seus pagamentos, quadro e pipeline aberto, dashboard comercial | `lib/finance/queries.ts`, `lib/pipeline/queries.ts`, `lib/dashboard/queries.ts` | totais menores sem aviso |
| B08 ✅ | Média | UTC ainda em períodos do dashboard, CRM, produção e padrões de data dos formulários (vencidos, caixa e MRR já corrigidos) | `managerial-dashboard.tsx`, `crm/dashboard/page.tsx`, `production/indicators.ts` | período deslocado em um dia |
| B27 | Baixa | DRE e rentabilidade ainda somam em ponto flutuante | `getDre`, `getClientProfitability` | diferença de centavos possível |
| B28 | Baixa | "Perdidos" conta entradas em LOST, não leads distintos; total da coluna WON mistura `tcv` e `mrr` | `lib/crm-dashboard/queries.ts`, `lib/pipeline/queries.ts` | contagem inflada |
| B29 | Baixa | Agendamento público de vendedor desativado continua ativo | `get_public_booking_link_context` | reunião sem responsável |

Isolamento por organização: nas consultas revisadas há filtro por `organization_id` ou RLS. `lib/events/dispatch.ts` lê lead por id com `service_role`; o id vem do próprio intake (baixo risco).

| B30 | Baixa | Dependências de desenvolvimento com alertas (`brace-expansion`, `@vitest/mocker`); produção limpa | `npm audit` | só ambiente de build/teste |
| B31 | Baixa | Eventos do Google Calendar usam `America/Sao_Paulo` fixo | `lib/scheduling/google-sync.ts` | rótulo de fuso no evento |
| B32 | Média | "Metas", "projetos", "experimentos" e "planejamento" de contas internas não têm entidade no sistema | schema | fora desta fase; exige especificação |

## Dependências

```
B13 ─► B15
B21 ─► cadastro da Santtorini
B01 ─► B16 ─► B17
B02, B03 ─► B15
B04–B08 ─► B14 ─► B15 ─► B20
B10 ─► B12, B14, B19
B14 + B17 ─► B18 ─► B19
```

Externas (proprietário): aplicar migrations (inclusive as de `docs/MIGRATIONS_PENDENTES.md`), configurar agendador e segredos no EasyPanel, validar a Meta na aplicação hospedada, responder D1–D7.

## Financeiro — primeira etapa

A, B, C e D (importador CSV) implementados localmente em 2026-12-14; validação na VPS pendente.

### Fora desta etapa
- Extrato CSV/OFX e conciliação bancária.
- Edição em lote de contratos; premissas de churn/renovação na projeção.
- Recorrência não mensal.

## Próximo incremento

**Validar esta fase na VPS** e então o primeiro incremento do Cockpit (B15, sem Santtorini), especificado em `2027-EXECUTIVE-COCKPIT-ARCHITECTURE.md` §9. B09/B01 continuam em paralelo.
