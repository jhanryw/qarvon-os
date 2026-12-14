# Masterplan 2027 — Arquitetura do Executive Cockpit (proposta)

Status: **aguardando aprovação** (`2027-DECISIONS.md`). Nada implementado.

## 1. Opções

| Critério | A. Módulo no Qarvon OS | B. Aplicação independente | C. Monorepo |
|---|---|---|---|
| Custo operacional | nenhum serviço novo | +1 app, deploy, domínio, banco | migração dos dois + pipeline |
| Autenticação | a existente | nova | não resolve |
| Segurança | amplia o valor de um login da Qarvon | melhor isolamento | igual a A ou B |
| Reuso | alto (`lib/dashboard-gerencial`, `lib/finance`) | baixo (duplica ou exige API) | alto, só após alinhar versões |
| Manutenção | baixa | média | alta: Next 16/14, React 19/18, zod 4/3, Tailwind 4/3 |

**Recomendação: A**, com o ERP integrado por contrato de API. Se outras pessoas da Qarvon não puderem sequer coexistir no mesmo sistema que números da Santtorini, escolher B. C não se justifica agora.

**Ressalva:** `docs/ARCHITECTURE.md` §3 proíbe compartilhar banco com a Santtorini. A proposta não compartilha banco, mas **guarda agregados da Santtorini no banco da Qarvon**: exige aprovação (D2).

## 2. Desenho

```
ERP ── GET /api/integrations/cockpit/v1/snapshot?from&to  (Bearer, só leitura, agregado)
                         ▲ pull agendado
Qarvon OS ── /api/jobs/cockpit-refresh ──► cockpit_snapshots ◄── coletor Qarvon (funções existentes)
                                           cockpit_alerts, job_runs
                         └──► /cockpit  (só membros autorizados)
```

- **Pull**, não push: o ERP não precisa conhecer o Qarvon OS e uma falha fica visível.
- A tela **lê apenas snapshots**: um ERP fora do ar não derruba nada; o último valor aparece marcado como desatualizado.
- Regras de cada número ficam no sistema de origem; o cockpit não recalcula.

**Contrato (v1):** `{ schema_version, company, generated_at, timezone, period, metrics:[{key, value|null, unit, status, source_updated_at, reason?}], alerts:[...] }`. Dinheiro trafega como **string decimal**.

**Estados:** `ok`, `partial`, `stale`, `unavailable` (com motivo). `null` nunca vira 0.

**Coletor Qarvon:** as funções atuais dependem de sessão (`getTenantContext`); o job não tem sessão. Extrair o cálculo puro e receber o cliente/organização por parâmetro, sem duplicar fórmulas.

## 3. Modelo de dados proposto (tabelas **novas**, não existem hoje)

- `cockpit_members(organization_id, profile_id)`
- `cockpit_snapshots(organization_id, company_key, metric_key, period_start, period_end, value numeric, unit, currency, status, reason, source_updated_at, collected_at)` — histórico preservado por coleta diária
- `job_runs(job, company_key, started_at, finished_at, status, error_code)`
- `cockpit_alerts` (§5)

## 4. Telas

Filtros globais: empresa (Qarvon, Santtorini, ambas lado a lado) e período. **Somas entre empresas não são feitas** (`2027-METRIC-DICTIONARY.md` §1).

| Tela | Qarvon | Santtorini |
|---|---|---|
| Visão geral | caixa, receita recebida, MRR, alertas críticos | faturamento, resultado, alertas críticos |
| Financeiro | DRE, caixa, vencidos | DRE mensal, despesas pendentes |
| Comercial | pipeline, conversão | vendas, ticket |
| Tráfego | Meta por moeda | custo de marketing lançado (manual) |
| Clientes | ativos, sem alinhamento | compradores, recompra |
| Produção | tarefas e atrasos | não se aplica |
| Operações | contratos a vencer, agenda | estoque |
| Alertas · Sincronizações | ambos | ambos |

Todo cartão mostra valor, "atualizado em", estado e link para a origem.

## 5. Central de alertas

| Campo | Conteúdo |
|---|---|
| `severity` | `INFO`, `WARNING`, `CRITICAL` (mesmos de `meta_marketing_alerts`) |
| `company_key`, `source` | empresa; módulo/regra de origem |
| `entity_type`, `entity_id`, `entity_label` | entidade relacionada (sem dado pessoal para a Santtorini) |
| `evidence` | jsonb: valor observado, threshold, período, coleta |
| `impact`, `recommended_action` | texto fixo por regra |
| `owner_profile_id` | responsável |
| `first_seen_at`, `last_seen_at` | datas |
| `state` | `OPEN`, `ACKNOWLEDGED`, `SNOOZED`, `RESOLVED` |
| `acknowledged_by/at`, `snoozed_until` | reconhecimento e adiamento |
| `resolved_at`, `resolution` | `AUTO` ou `MANUAL` |
| `dedup_key` | `empresa:regra:entidade`, índice único parcial em `resolved_at is null` |

**Regras de ciclo:** reaparecer atualiza `last_seen_at`; reconhecido continua reconhecido, salvo aumento de severidade; adiamento vencido volta a `OPEN`; condição ausente resolve automaticamente **somente se a coleta da fonte teve sucesso**.

**Thresholds** em `alert_rules(company_key, rule_key, enabled, severity, params jsonb)`.

| Regra inicial | Padrão | Origem |
|---|---|---|
| Sincronização falhou / atrasada | falha; ou sem sucesso há 3 h (Meta), 26 h (diários) | `sync_log`, `job_runs` |
| Projeção acima da verba | > 100% | `DEFAULT_ALERT_THRESHOLDS` |
| Ritmo fora do ideal | ±20% | idem |
| Verba quase esgotada | ≥ 90% | idem |
| Recebível vencido | > 0 dia, saldo em aberto | `receivables` |
| Contrato a vencer | usar a janela de `listContractsNeedingAttention` | `lib/contracts/queries.ts` |
| Tarefa atrasada | prazo < hoje, etapa não final | `production_tasks` |
| Margem do mês (ERP) | < 20% (crítico < 10%) | `getAlerts.ts` |
| Queda de faturamento (ERP) | > 20% **comparando mesmos dias do mês** | `getAlerts.ts`, corrigido |

Reutilizar o padrão da RPC `record_meta_marketing_alerts`; a avaliação passa a rodar no job, não na abertura da página.

## 6. Sincronizações e briefing

- **Sincronizações:** lista de `job_runs` + `sync_log`: última execução, último sucesso, atraso esperado, erro estrutural. Para detectar o próprio coletor parado, a tela mostra a idade da coleta.
- **Briefing diário:** determinístico, gerado após a coleta das 07:00 no timezone de cada empresa: alertas novos/críticos, caixa e vencidos, ontem vs. mesma data da semana anterior, pendências de hoje, fontes indisponíveis. Primeiro só na tela; envio por e-mail/WhatsApp é decisão separada. Resumo por IA, se desejado, é camada opcional.

## 9. Próximo incremento (especificação, não implementado)

**Cockpit 1 — visão Qarvon, somente leitura.**

- Rota `/cockpit`; acesso só com `has_executive_access()` (verificado no servidor). Item de menu apenas para quem tem.
- Indicadores já existentes, sem novo cálculo: caixa, recebido e pago no período, vencidos a receber e a pagar, MRR, pipeline aberto, alertas de tráfego ativos, última execução de cada job.
- Cada indicador mostra fonte, data de referência e estado: `ok`, `desatualizado` ou `indisponível` (nunca zero no lugar de falha).
- Reutiliza `lib/finance/metrics.ts`, `lib/crm-dashboard` e `meta_marketing_alerts`. `job_runs` globais são lidos no servidor após a checagem executiva.
- Fora: Santtorini, snapshots, thresholds, briefing e IA.
- Aceite: usuário sem concessão (inclusive `ADMIN`) é redirecionado; valores iguais aos dos módulos no mesmo período; job parado há mais de um ciclo aparece como desatualizado.
- Sem migration nova.
