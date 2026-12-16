# C4 — Market Intelligence (Incremento 1)

Status: implementado localmente; migration testada em Postgres descartável. **Não validado na aplicação hospedada.**

## O que existe
- Taxonomia `growth_niches` (208 nichos, sinônimos, modelo de funil). Só nomes: **nenhum número de mercado é semeado**.
- Referências: faixa, ponto médio marcado, aproximação, vigente, tipo de conversão, modelo de negócio, URL, metodologia, data de revisão.
- Toda alteração gera revisão (`growth_benchmark_revisions`); mudar o número revoga a aprovação pública. Simulações salvas mantêm o snapshot.
- Importação atômica e idempotente (CSV/JSON, até 1000 linhas), exportação e modelos.
- Calculadora: nicho, plataforma, investimento e ticket; demais premissas vêm de `lib/growth/select.ts`. Motor `growth-1.2.0`: conversão global, Meta + Google, ROI.

## Regras
- Taxa só é aplicada sobre custo de mesma base (lead, conversa, visita).
- Referência de uma plataforma não vale para outra; sem plataforma vale para ambas.
- Vencida = revisão (ou data) há mais de 12 meses; é sinalizada, não bloqueada.

## Arquivo de importação
Separador `;` ou `,`. Colunas: ver `templates/referencias.csv`. Obrigatórias: `niche`, `metric`, `value` (ou `value_low` + `value_high`), `source`, `reference_date` (AAAA-MM-DD), `metric_definition`. Taxas em % (`12,5`). `category` cria nicho não catalogado.
`metric`: CPL, COST_PER_CONVERSATION, COST_PER_QUALIFIED_LEAD, COST_PER_APPOINTMENT, CPA_PURCHASE, CAC, CPC, CPM, CTR, QUALIFICATION_RATE, SCHEDULING_RATE, SHOW_RATE, CLOSE_RATE, LEAD_TO_SALE, ECOMMERCE_CONVERSION, ROAS, AVG_TICKET, CONTRIBUTION_MARGIN, CONVERSION_DAYS.
`conversion_type`: LEAD, CONVERSATION, VISIT, QUALIFIED_LEAD, APPOINTMENT, PURCHASE.

## Implantação (não executada)
Backup e aplicar `20261228100000_market_intelligence.sql` (depois da 20261227) antes do deploy do código.

## Implantação e rollback

1. Backup do banco.
2. Aplicar `20261228100000_market_intelligence.sql` (o código anterior continua funcionando com ela).
3. Publicar o código novo.

Rollback: voltar o código primeiro e só então executar `docs/growth/rollback/20261228100000_market_intelligence.rollback.sql`. Ele apaga nichos, histórico de versões e campos novos, e aborta se existirem referências com métricas novas. O código anterior quebra a tela de referências se encontrar essas métricas.

Comportamento que muda já com a migration: editar valor, nicho, métrica ou plataforma de uma referência revoga a aprovação pública, mesmo pela tela antiga.
