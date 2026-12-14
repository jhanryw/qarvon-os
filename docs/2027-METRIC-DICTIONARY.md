# Masterplan 2027 — Dicionário de indicadores

Complementa `docs/METRICS.md` (Qarvon). `Q` = Qarvon OS, `S` = Santtorini (ERP). Frequências são a **proposta** de coleta do cockpit, não o que existe hoje. "Defeito Qn" remete a `2027-AUDIT.md` §6.

## 1. Regras gerais

- Dinheiro em `numeric`, BRL salvo indicação; moedas diferentes nunca são somadas.
- Ausente = `null` + estado `unavailable` e motivo. Zero só quando a fonte foi lida e não há registros.
- Denominador zero ou nulo → `null`. Percentuais são razões recalculadas sobre somas, nunca média de taxas.
- Períodos inclusivos, no timezone da empresa.
- Estado `stale`: coleta mais antiga que o dobro da frequência.
- Validação comum: consulta completa (sem truncamento), moeda e timezone presentes, período `de ≤ até`; reconciliar com a tela de origem.
- **Não equivaler:** contratado ≠ faturado ≠ recebido; ROAS ≠ lucro; margem de contribuição ≠ lucro líquido.
- **Não consolidar entre empresas:** receita Q (recebíveis de serviços) com receita S (vendas de varejo); conversão de leads com vendas; MRR com faturamento.
- Atribuição: só onde indicado; nos demais, "não se aplica".

## 2. Financeiro — Qarvon

### Q-FIN-01 Receita recebida

| Campo | Definição |
|---|---|
| Descrição | Caixa efetivamente recebido |
| Fórmula | Σ `receivable_payments.amount` |
| Unidade | BRL |
| Fonte | `receivable_payments` |
| Filtros | organização; pagamentos não estornados |
| Período | `paid_at` no período |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido: estornados eram somados |

### Q-FIN-02 Receita por competência

| Campo | Definição |
|---|---|
| Descrição | Receita da competência, recebida ou não |
| Fórmula | Σ `receivables.amount` |
| Unidade | BRL |
| Fonte | `receivables` |
| Filtros | status PENDING, PARTIALLY_PAID, PAID |
| Período | `competence_date` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-FIN-03 Receita contratada futura

| Campo | Definição |
|---|---|
| Descrição | Valor contratado no horizonte; não é recebido |
| Fórmula | pontual: `total_value` se `starts_at` no horizonte; recorrente: `monthly_value` × meses de interseção |
| Unidade | BRL |
| Fonte | `contracts` |
| Filtros | status ACTIVE |
| Período | horizonte escolhido |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | contrato sem valor ou início é ignorado e deve ser contado como pendência |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | `getContractedFutureRevenue`. O dashboard gerencial ainda a marca como não disponível |

### Q-FIN-04 Despesa paga

| Campo | Definição |
|---|---|
| Descrição | Saídas efetivas |
| Fórmula | Σ `payable_payments.amount` |
| Unidade | BRL |
| Fonte | `payable_payments` |
| Filtros | organização; pagamentos não estornados |
| Período | `paid_at` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido: estornados eram somados |

### Q-FIN-05 Resultado operacional (DRE)

| Campo | Definição |
|---|---|
| Descrição | Resultado por competência; não é caixa nem lucro líquido |
| Fórmula | receita bruta − deduções − custos diretos − despesas operacionais |
| Unidade | BRL |
| Fonte | `receivables`, `receivable_category_splits`, `payables`, `financial_categories` |
| Filtros | status não cancelado |
| Período | `competence_date` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | exibir receita e despesa sem categoria; se > 0, estado `partial` |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Defeito Q8 |

### Q-FIN-06 Saldo de caixa

| Campo | Definição |
|---|---|
| Descrição | Saldo na data |
| Fórmula | saldo inicial + recebimentos − pagamentos não estornados |
| Unidade | BRL |
| Fonte | `financial_accounts`, pagamentos |
| Filtros | todas as contas, ativas e inativas (D6); filtro opcional por conta aplicado a saldo e movimentos |
| Período | posição em data |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | pode ser negativo; reconciliar com extrato |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido (B06). Não há transferência entre contas no schema. `initial_balance` não tem data: vale para qualquer data histórica |

### Q-FIN-07 Contas a receber vencidas

| Campo | Definição |
|---|---|
| Descrição | Saldo em aberto vencido |
| Fórmula | Σ max(`amount` − pagamentos não estornados, 0) com `due_date` < hoje |
| Unidade | BRL |
| Fonte | `receivables`, `receivable_payments` |
| Filtros | PENDING, PARTIALLY_PAID |
| Período | posição hoje |
| Timezone | organizations.timezone |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido (B05) |

### Q-FIN-08 Contas a pagar vencidas

| Campo | Definição |
|---|---|
| Descrição | Saldo a pagar vencido |
| Fórmula | Σ max(`amount` − pagamentos não estornados, 0) com `due_date` < hoje |
| Unidade | BRL |
| Fonte | `payables`, `payable_payments` |
| Filtros | PENDING, PARTIALLY_PAID |
| Período | posição hoje |
| Timezone | organizations.timezone |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido (B05) |

### Q-FIN-09 MRR contratado

| Campo | Definição |
|---|---|
| Descrição | Mensalidade vigente; não é recebido |
| Fórmula | Σ `monthly_value` de contratos vigentes na data de referência |
| Unidade | BRL/mês |
| Fonte | `contracts` |
| Filtros | ACTIVE, RECURRING, `starts_at` ≤ data ≤ `ends_at` (nulos = sem limite) |
| Período | posição hoje |
| Timezone | organizations.timezone |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Corrigido (B07). Status é o atual: datas passadas não reconstituem contratos encerrados. `auto_renew` não estende `ends_at`. Contas internas não aceitam contrato (B21). Contrato substituído por renovação ativa não soma (B22) |

### Q-FIN-10 Margem de contribuição por cliente

| Campo | Definição |
|---|---|
| Descrição | Receita menos custos diretos atribuídos |
| Fórmula | receita competência − `payables` com `client_id` |
| Unidade | BRL |
| Fonte | `receivables`, `payables` |
| Filtros | com cliente |
| Período | `competence_date` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | custo somente quando `payables.client_id` preenchido; sem rateio |

## 3. Financeiro e vendas — Santtorini

### S-FIN-01 Faturamento do dia

| Campo | Definição |
|---|---|
| Descrição | Vendas registradas no dia; não é recebido |
| Fórmula | Σ `sales.total` |
| Unidade | BRL |
| Fonte | `sales` |
| Filtros | `company_id`; status fora de cancelled/returned |
| Período | `sale_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | `getTodayRevenue`. Inclui frete cobrado; difere da receita líquida da DRE |

### S-FIN-02 Receita líquida (DRE)

| Campo | Definição |
|---|---|
| Descrição | Receita por competência |
| Fórmula | subtotal − desconto − cashback − reversões |
| Unidade | BRL |
| Fonte | `vw_dre_mensal.receita_liquida` |
| Filtros | `company_id` |
| Período | mensal; sem valor diário |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | pode ser negativa; reconciliar com a tela DRE |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Confirmar versão da view em produção (E3) |

### S-FIN-03 Lucro bruto e margem

| Campo | Definição |
|---|---|
| Descrição | Após custo da mercadoria |
| Fórmula | receita líquida − CMV; margem = lucro bruto / receita líquida |
| Unidade | BRL; % |
| Fonte | `vw_dre_mensal` |
| Filtros | `company_id` |
| Período | mensal |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | pode ser negativo |
| Denominador | receita líquida; ≤ 0 → `null` no cockpit (a view devolve 0) |
| Atribuição | não se aplica |

### S-FIN-04 Resultado operacional

| Campo | Definição |
|---|---|
| Descrição | Lucro bruto menos despesas lançadas |
| Fórmula | lucro_bruto − total_opex |
| Unidade | BRL |
| Fonte | `vw_dre_mensal` |
| Filtros | `company_id` |
| Período | mensal |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | pode ser negativo; depende de despesas lançadas |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### S-FIN-05 Despesas pendentes e agendadas

| Campo | Definição |
|---|---|
| Descrição | Obrigações não pagas |
| Fórmula | Σ `amount` com vencimento no período |
| Unidade | BRL |
| Fonte | `finance_entries` |
| Filtros | `type`=expense; `payment_status` pending ou scheduled |
| Período | `reference_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Separar vencidas (`reference_date` < hoje). Depende das migrations de status aplicadas |

### S-FIN-06 Recebido em caixa e saldo

| Campo | Definição |
|---|---|
| Descrição | Caixa efetivo |
| Fórmula | a definir |
| Unidade | BRL |
| Fonte | não verificada |
| Filtros | — |
| Período | — |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | sempre `unavailable` |
| Validação | — |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Não implementar até mapear como vendas parceladas e repasses de marketplace entram em `finance_entries` |

### S-VEN-01 Pedidos

| Campo | Definição |
|---|---|
| Descrição | Quantidade de vendas |
| Fórmula | contagem de `sales` |
| Unidade | unidades |
| Fonte | `sales` |
| Filtros | como S-FIN-01; separar `sale_type` |
| Período | `sale_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### S-VEN-02 Ticket médio

| Campo | Definição |
|---|---|
| Descrição | Valor médio por venda |
| Fórmula | Σ total / pedidos |
| Unidade | BRL |
| Fonte | `sales` |
| Filtros | como S-FIN-01 |
| Período | `sale_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | pedidos; 0 → `null` |
| Atribuição | não se aplica |
| Situação | O ERP hoje devolve 0 quando não há pedidos |

## 4. Tráfego pago — Qarvon (Meta)

### Q-TRF-01 Investimento

| Campo | Definição |
|---|---|
| Descrição | Valor gasto |
| Fórmula | Σ `spend` |
| Unidade | moeda da conta |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | sem sincronização → indisponível; nunca 0 |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-TRF-02 Impressões e cliques

| Campo | Definição |
|---|---|
| Descrição | Volume entregue |
| Fórmula | Σ `impressions`; Σ `clicks` |
| Unidade | contagem |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-03 CTR

| Campo | Definição |
|---|---|
| Descrição | Taxa de clique |
| Fórmula | Σ clicks / Σ impressions |
| Unidade | % |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | impressões; 0 → `null` |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-04 CPC

| Campo | Definição |
|---|---|
| Descrição | Custo por clique |
| Fórmula | Σ spend / Σ clicks |
| Unidade | moeda |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | cliques; 0 → `null` |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-05 CPM

| Campo | Definição |
|---|---|
| Descrição | Custo por mil impressões |
| Fórmula | Σ spend × 1000 / Σ impressions |
| Unidade | moeda |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | impressões; 0 → `null` |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-06 Custo por resultado

| Campo | Definição |
|---|---|
| Descrição | Por meta: conversas, leads ou compras; nunca misturar |
| Fórmula | spend elegível / resultados |
| Unidade | moeda |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | resultados do tipo; 0 → `null` |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |
| Situação | `lib/meta-marketing/results.ts`; marcar parcial quando houver conjunto sem dado |

### Q-TRF-07 ROAS atribuído

| Campo | Definição |
|---|---|
| Descrição | Valor de conversão sobre gasto; **não é lucro** |
| Fórmula | Σ `conversion_value` / Σ `spend` |
| Unidade | razão |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | todas as linhas nulas → `null` |
| Validação | ≥ 0; validação comum |
| Denominador | spend; 0 → `null` |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-08 Alcance e frequência

| Campo | Definição |
|---|---|
| Descrição | Não aditivos |
| Fórmula | somente o valor diário ou do período informado pela Meta |
| Unidade | contagem; razão |
| Fonte | Meta `ad_metrics_daily` |
| Filtros | nível conta (não somar com campanha/conjunto/anúncio); cliente e conta |
| Período | `date` |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | hora em hora |
| Dados ausentes | período com vários dias → indisponível |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | atribuição reportada pela Meta; janela a documentar na validação real; não é venda confirmada |

### Q-TRF-09 Verba consumida e projeção

| Campo | Definição |
|---|---|
| Descrição | Ritmo contra o planejado |
| Fórmula | consumido = gasto / verba; projeção conforme `budget.ts` |
| Unidade | %; moeda |
| Fonte | `budget_periods`, `budget_period_accounts`, `ad_metrics_daily` |
| Filtros | períodos ACTIVE, mesma moeda |
| Período | período da verba |
| Timezone | `date` conforme a conta de anúncios; conferir contra o timezone da organização |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | sem verba → indisponível |
| Validação | ≥ 0; validação comum |
| Denominador | verba planejada; 0 → `null` |
| Atribuição | não se aplica |

### S-MKT-01 Custo de marketing lançado

| Campo | Definição |
|---|---|
| Descrição | Despesa manual; não mede desempenho de anúncios |
| Fórmula | Σ `marketing_costs.amount` |
| Unidade | BRL |
| Fonte | `marketing_costs` |
| Filtros | `company_id` |
| Período | `cost_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | sem lançamento é 0 lançado, sinalizado como preenchimento manual |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Não somar com S-FIN (sincroniza para `finance_entries`). Sem ROAS nem CPL |

## 5. Comercial — Qarvon

### Q-COM-01 Leads recebidos

| Campo | Definição |
|---|---|
| Descrição | Leads criados |
| Fórmula | contagem |
| Unidade | unidades |
| Fonte | `leads.created_at` |
| Filtros | organização |
| Período | criação |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Defeito Q5 (limites em UTC) |

### Q-COM-02 Propostas registradas

| Campo | Definição |
|---|---|
| Descrição | Propostas criadas, não 'em aberto' |
| Fórmula | contagem |
| Unidade | unidades |
| Fonte | `proposals.created_at` |
| Filtros | organização |
| Período | criação |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-COM-03 Fechamentos

| Campo | Definição |
|---|---|
| Descrição | Negócios ganhos |
| Fórmula | contagem de `deals` |
| Unidade | unidades |
| Fonte | `deals` |
| Filtros | organização |
| Período | `closed_at` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-COM-04 Receita vendida

| Campo | Definição |
|---|---|
| Descrição | Valor fechado; não é recebido |
| Fórmula | Σ `tcv` e Σ `mrr`, exibidos separados |
| Unidade | BRL; BRL/mês |
| Fonte | `deals` |
| Filtros | organização |
| Período | `closed_at` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | origem do lead (`leads.lead_source_id`) |

### Q-COM-05 Ticket médio

| Campo | Definição |
|---|---|
| Descrição | Média por fechamento |
| Fórmula | Σ(`mrr`+`tcv`) / fechamentos |
| Unidade | BRL |
| Fonte | `deals` |
| Filtros | organização |
| Período | `closed_at` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | fechamentos; 0 → `null` |
| Atribuição | não se aplica |
| Situação | Mistura mensal com pontual: rotular como tal |

### Q-COM-06 Conversão por coorte

| Campo | Definição |
|---|---|
| Descrição | Leads do período que fecharam em qualquer data |
| Fórmula | leads da coorte com deal / leads da coorte |
| Unidade | % |
| Fonte | `leads`, `deals` |
| Filtros | coorte por criação |
| Período | criação do lead |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | 0–100%; coortes recentes ainda amadurecem |
| Denominador | leads da coorte; 0 → `null` |
| Atribuição | origem do lead |

### Q-COM-07 Perdas

| Campo | Definição |
|---|---|
| Descrição | Entradas em estágio LOST |
| Fórmula | contagem no histórico |
| Unidade | unidades |
| Fonte | `lead_stage_history`, `pipeline_stages` |
| Filtros | `stage_type`=LOST |
| Período | `changed_at` |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-COM-08 Pipeline aberto

| Campo | Definição |
|---|---|
| Descrição | Valor estimado em aberto |
| Fórmula | Σ `leads.estimated_value` |
| Unidade | BRL |
| Fonte | `leads`, `pipeline_stages` |
| Filtros | estágio OPEN |
| Período | posição atual |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | leads sem valor: informar a quantidade |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-COM-09 Pipeline ponderado

| Campo | Definição |
|---|---|
| Descrição | Fora do escopo até haver dados |
| Fórmula | — |
| Unidade | BRL |
| Fonte | inexistente |
| Filtros | — |
| Período | — |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `unavailable` |
| Validação | — |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | exige probabilidade por estágio, não verificada |

### Q-COM-10 CAC e LTV

| Campo | Definição |
|---|---|
| Descrição | Fora do escopo até haver dados |
| Fórmula | — |
| Unidade | BRL |
| Fonte | inexistente |
| Filtros | — |
| Período | — |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `unavailable` |
| Validação | — |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | custos e histórico insuficientes (`docs/METRICS.md` §35-36) |

## 6. Clientes

### Q-CLI-01 Clientes ativos

| Campo | Definição |
|---|---|
| Descrição | Carteira atual |
| Fórmula | contagem |
| Unidade | unidades |
| Fonte | `clients` |
| Filtros | status ACTIVE |
| Período | posição atual |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-CLI-02 Sem alinhamento recente

| Campo | Definição |
|---|---|
| Descrição | Clientes a contatar |
| Fórmula | contagem conforme `listClientsOverdueForFollowUp` |
| Unidade | unidades |
| Fonte | `clients`, `client_alignment_meetings` |
| Filtros | ativos |
| Período | posição atual |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-CLI-03 Churn de clientes e MRR

| Campo | Definição |
|---|---|
| Descrição | Perdas de carteira |
| Fórmula | a definir |
| Unidade | %; BRL |
| Fonte | sem histórico suficiente |
| Filtros | — |
| Período | mensal |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `unavailable` |
| Validação | — |
| Denominador | base inicial do mês (a aprovar) |
| Atribuição | não se aplica |
| Situação | Não implementar |

### S-CLI-01 Compradores e recompra

| Campo | Definição |
|---|---|
| Descrição | Clientes com compra no período |
| Fórmula | distintos `customer_id`; recompra = com compra anterior / compradores |
| Unidade | unidades; % |
| Fonte | `sales` |
| Filtros | excluir cancelled/returned e `customers.is_anonymous` |
| Período | `sale_date` |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | compradores; 0 → `null` |
| Atribuição | não se aplica |
| Situação | Novo cálculo |

## 7. Produção — Qarvon

### Q-PRD-01 Tarefas atrasadas

| Campo | Definição |
|---|---|
| Descrição | Prazo estourado |
| Fórmula | contagem com `production_deadline` < hoje |
| Unidade | unidades |
| Fonte | `production_tasks`, `production_stages` |
| Filtros | não arquivadas, etapa não final |
| Período | posição atual |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | sem prazo não conta; informar quantidade sem prazo |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Defeito Q5 |

### Q-PRD-02 Entregas e gravações próximas

| Campo | Definição |
|---|---|
| Descrição | Agenda de produção |
| Fórmula | contagem por `production_deadline` / `capture_date` |
| Unidade | unidades |
| Fonte | `production_tasks` |
| Filtros | não arquivadas |
| Período | janela escolhida |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-PRD-03 Tarefas concluídas

| Campo | Definição |
|---|---|
| Descrição | Entradas em etapa final |
| Fórmula | contagem distinta por tarefa |
| Unidade | unidades |
| Fonte | `production_task_stage_history` |
| Filtros | etapa final |
| Período | data da mudança |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Novo cálculo |

## 8. Operação

### Q-OPE-01 Contratos que exigem atenção

| Campo | Definição |
|---|---|
| Descrição | Vencimento/renovação |
| Fórmula | conforme `listContractsNeedingAttention` |
| Unidade | unidades |
| Fonte | `contracts` |
| Filtros | ACTIVE |
| Período | posição atual |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### Q-OPE-02 Reuniões agendadas

| Campo | Definição |
|---|---|
| Descrição | Compromissos; não comprova realização |
| Fórmula | contagem não cancelada |
| Unidade | unidades |
| Fonte | `appointments` |
| Filtros | status ≠ CANCELLED |
| Período | janela |
| Timezone | organizations.timezone (padrão America/Sao_Paulo) |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |

### OPE-03 Saúde das rotinas

| Campo | Definição |
|---|---|
| Descrição | Sucesso das sincronizações (Q e S) |
| Fórmula | execuções com sucesso / execuções; idade do último sucesso |
| Unidade | %; horas |
| Fonte | `sync_log`; `job_runs` (a criar) |
| Filtros | por job |
| Período | 24 h e 7 dias |
| Timezone | UTC armazenado; exibido no timezone da empresa |
| Atualização | hora em hora |
| Dados ausentes | sem execuções = alerta, não 100% |
| Validação | ≥ 0; validação comum |
| Denominador | execuções; 0 → `null` |
| Atribuição | não se aplica |

### S-OPE-01 Itens em ruptura ou estoque baixo

| Campo | Definição |
|---|---|
| Descrição | Disponibilidade |
| Fórmula | contagem de variações no limite |
| Unidade | unidades |
| Fonte | `stock_balances` / `mv_stock_status` (colunas a confirmar) |
| Filtros | `company_id`; produtos ativos; kits à parte |
| Período | posição atual |
| Timezone | America/Fortaleza |
| Atualização | diária; hora em hora para o dia corrente |
| Dados ausentes | `null`/indisponível se a consulta falhar |
| Validação | ≥ 0; validação comum |
| Denominador | não se aplica |
| Atribuição | não se aplica |
| Situação | Limite em `parameters.stock_min_alert_qty` no schema base; confirmar em produção |

## Fase 02 — regras transversais (2026-12-13)

- "Hoje", competência e limites de período usam `organizations.timezone`.
- Contas internas ficam fora de clientes ativos, margem por cliente, MRR, receita, inadimplência, ticket e pipeline.
- Renovação: o mês da virada pertence ao contrato novo (MRR, geração e receita contratada futura).
