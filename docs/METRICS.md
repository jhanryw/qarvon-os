# Qarvon OS — Metrics Dictionary

Este documento define a semântica oficial das métricas.

Nenhum dashboard deve inventar definições próprias.

---

# 1. Regra geral

Toda métrica deve possuir:

- definição
- período
- fonte
- filtros
- fórmula

Métricas iguais devem produzir o mesmo resultado em qualquer tela.

---

# 2. Leads recebidos

Quantidade de leads criados durante o período.

Fonte:

leads.created_at

---

# 3. Leads qualificados

Quantidade de leads que entraram no estágio considerado QUALIFIED durante o período.

Utilizar histórico de estágio.

Não utilizar apenas estágio atual.

---

# 4. Reuniões

Quantidade de atividades MEETING realizadas no período.

Fonte:

activities

type = MEETING

A definição poderá evoluir para separar:

agendada
realizada
cancelada
no-show

quando necessário.

---

# 5. Propostas

Quantidade de propostas comerciais registradas no período.

Na primeira versão poderá utilizar atividade:

PROPOSAL

Caso propostas ganhem entidade própria, migrar a fonte oficial.

---

# 6. Vendas

Quantidade de deals com won_at dentro do período.

---

# 7. Receita vendida

Soma de deals.amount fechados no período.

Não significa dinheiro recebido.

---

# 8. Novo MRR

Soma de recurring_amount de novos contratos/deals recorrentes fechados no período.

Não incluir receita one-time.

---

# 9. Ticket médio

Receita vendida / quantidade de vendas

Se vendas = 0:

retornar 0 ou null conforme padrão definido na implementação.

Nunca dividir por zero.

---

# 10. Conversão geral

Vendas originadas dos leads da coorte / leads da coorte.

IMPORTANTE:

Conversão por coorte e conversão por eventos no período são conceitos diferentes.

Dashboards devem identificar claramente qual metodologia está sendo utilizada.

Preferência para análises de eficiência comercial:

coorte por data de entrada do lead.

---

# 11. Conversão entre etapas

Número de leads que chegaram à etapa seguinte
/
número de leads que chegaram à etapa anterior

Utilizar histórico.

---

# 12. Pipeline aberto

Soma do estimated_value dos leads atualmente em estágios OPEN.

---

# 13. Pipeline ponderado

Para cada oportunidade aberta:

estimated_value × stage_probability

Somar resultados.

Exemplo:

R$ 10.000
probabilidade 30%

pipeline ponderado = R$ 3.000

---

# 14. Lead time total

Tempo entre:

lead.created_at

e

deal.won_at

Considerar apenas negócios ganhos.

Apresentar preferencialmente:

média
mediana

A mediana é importante para reduzir distorção por outliers.

---

# 15. Tempo até primeiro contato

Tempo entre:

lead.created_at

e

primeira atividade considerada contato.

Atividades elegíveis inicialmente:

CALL
WHATSAPP
EMAIL

---

# 16. Tempo por estágio

Tempo entre:

entrada no estágio

e

entrada no próximo estágio.

Fonte:

lead_stage_history.

Se lead ainda estiver no estágio:

tempo atual = now() - entered_at.

---

# 17. Win rate

Deals ganhos
/
oportunidades encerradas

Onde:

encerradas = WON + LOST

Não confundir com conversão lead → venda.

---

# 18. Loss rate

Deals/oportunidades perdidas
/
oportunidades encerradas

---

# 19. Meta atingida

realizado / meta × 100

---

# 20. Meta restante

max(meta - realizado, 0)

---

# 21. Cobertura de pipeline

pipeline aberto
/
meta restante

Exemplo:

Pipeline = R$ 30.000
Meta restante = R$ 10.000

Cobertura = 3x

Quando meta restante = 0, não realizar divisão normal.

Exibir meta atingida.

---

# 22. Origem

Performance por origem deve permitir:

leads
vendas
conversão
receita vendida
novo MRR
ticket médio

Não atribuir vendas por origem diferente daquela registrada no lead sem modelo formal de atribuição.

---

# 23. Performance por vendedor

Inicialmente utilizar owner/responsável da oportunidade no fechamento.

Métricas:

leads
reuniões
propostas
vendas
receita
novo MRR
conversão

Se futuramente houver múltiplos vendedores por deal, definir modelo de atribuição antes de alterar métricas.

---

# FINANCEIRO

---

# 24. Receita recebida

Soma dos recebimentos efetivamente realizados no período.

Regime:

caixa.

---

# 25. Receita por competência

Receita reconhecida na competência correspondente.

Regime:

competência.

Não confundir com recebimento.

---

# 26. Despesa paga

Soma de pagamentos efetivamente realizados.

Regime:

caixa.

---

# 27. Despesa por competência

Despesas atribuídas à competência.

Regime:

competência.

---

# 28. Saldo de caixa

Saldo inicial
+ recebimentos
- pagamentos

Considerando movimentações efetivamente realizadas.

---

# 28.1 Receita prevista

Soma das contas a receber (`receivables`) já geradas, ainda não
totalmente recebidas (`PENDING`/`PARTIALLY_PAID`), com vencimento
(`due_date`) dentro do período.

Diferente de "receita por competência" (§25 — inclui tudo da
competência, recebido ou não) e de "receita contratada futura" (§28.2 —
valor do contrato, mesmo que nenhum receivable tenha sido gerado ainda).

Implementado em `lib/finance/metrics.ts:getProjectedReceivables`.

---

# 28.2 Receita contratada futura

Soma do valor CONTRATADO (não necessariamente já gerado como conta a
receber) que se tornará receita dentro de um horizonte selecionado
`[from, to]`.

Para cada contrato `ACTIVE`:

- `ONE_TIME`: soma `total_value` se `starts_at` cair dentro do
  horizonte.
- `RECURRING`: soma `monthly_value × número de meses-calendário` da
  interseção entre `[starts_at, ends_at]` do contrato e `[from, to]` do
  horizonte.

Regra crítica: um contrato de vigência indeterminada (`ends_at` nulo)
**nunca** é projetado além do fim do horizonte selecionado — o limite
superior efetivo é sempre `min(ends_at, to)` quando `ends_at` existe,
ou `to` quando não existe. Não representa receita futura garantida ou
infinita.

Diferente de:

- **Receita prevista** (§28.1, baseada em `receivables` já gerados —
  pode haver contrato sem receivable ainda, e vice-versa um receivable
  manual sem contrato).
- **MRR** (§32 — valor mensal corrente, sem horizonte nem projeção).

Implementado em `lib/finance/metrics.ts:getContractedFutureRevenue`.

---

# 29. Contas a receber

Soma das obrigações de clientes ainda não recebidas/canceladas.

---

# 30. Contas a pagar

Soma das obrigações ainda não pagas/canceladas.

---

# 31. DRE

Utiliza regime de competência.

Fluxo de caixa utiliza regime de caixa.

Esses conceitos nunca devem ser misturados.

---

# 32. MRR

Receita recorrente mensal ativa.

A metodologia exata será especificada antes da implementação de contratos complexos.

---

# 33. Churn MRR

MRR perdido através de cancelamentos/reduções no período.

Implementar somente quando existir histórico contratual suficiente.

---

# 34. Net New MRR

New MRR
+ Expansion MRR
- Contraction MRR
- Churn MRR

Não implementar versões simplificadas incorretas apenas para preencher dashboard.

---

# 35. CAC

Implementar somente quando os custos de aquisição estiverem corretamente registrados e atribuídos.

Não estimar CAC usando dados incompletos.

---

# 36. LTV

Não implementar até existir metodologia formal aprovada.

Evitar métricas de vaidade calculadas com histórico insuficiente.
---

## Regras de aplicação (2026-12-13)

- §32 MRR: contratos recorrentes `ACTIVE` vigentes na data de referência; um contrato substituído por renovação ativa não soma.
- Vencidos: saldo em aberto (sem pagamentos estornados) com vencimento anterior a hoje no fuso da organização.
- Caixa: saldo inicial + recebimentos − pagamentos não estornados, incluindo contas inativas.
- Contas internas não entram em métricas comerciais nem em contagem de clientes.

## Ajustes do financeiro (2026-12-14)
- **Caixa (saldo):** por conta, abertura (ou saldo inicial) + recebimentos − pagamentos ± transferências não estornados; a partir da data de abertura, só movimentos dessa data em diante.
- **Receita/despesa (caixa e competência), DRE e receita prevista:** excluem categorias `NON_OPERATING`. Em aberto/vencidos incluem todos os títulos.
- **Fluxo projetado:** saldo em aberto pela maior data entre vencimento e agendamento, de hoje em diante; vencidos aparecem à parte.
- Despesa sem categoria é informada como pendente de classificação e não entra na DRE.

## Receita recorrente, projeção e LTV (2026-12-14)
- **MRR:** inalterado (contratual).
- **Recorrente não contratual:** recorrências de receita ativas e vigentes no mês de referência, categorias operacionais.
- **Recorrente total:** MRR + não contratual. Um título não pode ter contrato e recorrência ao mesmo tempo.
- **Recorrente recebida:** recebimentos não estornados no período de títulos de contrato recorrente ou de recorrência.
- **Projeção (30/60/90/180/365):** saldo de hoje + em aberto por data esperada + ocorrências de contratos e recorrências ainda não geradas (mês corrente em diante). Vencidos a receber fora; vencidos a pagar contam. Ocorrência do mês corrente não gerada e já passada entra como esperada hoje.
- **Cenários (simulação, não persistida):** "sem inadimplência" = vencidos recebidos hoje; ajuste manual de valor/data por recebimento.
- **LTV histórico:** informado; recebido antes da data de corte (padrão 2027-01-01).
- **LTV realizado no sistema:** recebimentos operacionais não estornados com data >= corte. **Total:** soma dos dois.
- **Receita contratada futura (cliente):** contratos vigentes, em aberto não vencido + não gerado, até o maior término (sem término: 365 dias, sinalizado).
- **LTV projetado:** total + contratada futura; só quando todo contrato recorrente vigente tem término. Sem renovação nem cancelamento.
- **Margem de contribuição (cliente):** receita por competência − despesas vinculadas; sempre parcial, sem rateio.

## LTV da carteira (2026-12-14)
- **Acumulado ativo / médio ativo / médio encerrado / por nicho:** LTV total (histórico + realizado) dos clientes com histórico completo; sempre com amostra/população.
- **Permanência média:** meses desde o início; encerrados, até o maior término de contrato (sem término: fora da amostra).
- **Receita futura contratada:** contratos, não vencida, 365 dias.
- **Concentração:** 5 maiores clientes sobre a receita por competência dos últimos 12 meses (inclui o mês atual até hoje).
- **LTV/CAC:** soma(LTV)/soma(CAC) dos clientes com histórico completo e CAC > 0.
