# Guia de preenchimento da pesquisa de benchmarks

Arquivos: `nichos.csv` (208 nichos), `modelo-importacao.csv` (cabeçalho exato), `exemplo-preenchido.csv` (**valores fictícios, não importar**).

Importar em **Growth → Referências → importação em lote**: primeiro "validar", depois "confirmar".

## Identificador do nicho
Na coluna `niche` use o `slug` de `nichos.csv` (recomendado), o nome ou um sinônimo. Um nicho fora da lista só é criado se `category` for informada.

## Formato
- CSV em UTF-8, separado por `;` (ou `,` com os campos entre aspas quando necessário). Até 1000 linhas por arquivo.
- Uma linha por nicho + métrica + plataforma + fonte + período.
- Decimais com vírgula: `12,50`. **Não use ponto de milhar sem vírgula**: `1.500` é lido como 1,5. Escreva `1500` ou `1.500,00`.
- Taxas em porcentagem: `12,5` = 12,5%.
- Datas `AAAA-MM-DD`.

## Colunas
| Coluna | Obrigatória | Valores aceitos / limite |
|---|---|---|
| niche | sim | slug, nome ou sinônimo (até 120) |
| metric | sim | ver tabela de métricas |
| value | sim, ou a faixa completa | número ≥ 0; custos > 0; taxas 0 a 100 |
| value_low, value_high | se não houver `value` | sem `value`, o ponto médio é calculado e marcado como hipótese; inferior ≤ superior |
| source | sim | texto (até 300) |
| reference_date | sim | data da publicação ou coleta |
| metric_definition | sim | como a fonte calcula o número (até 500) |
| category | só para nicho novo | até 80 |
| sub_niche | não | até 120 |
| business_model | não | até 80 (ex.: Varejo, Atacado) |
| platform | não | `Meta` ou `Google`; vazio = vale para qualquer plataforma |
| objective | não | até 120 |
| conversion_type | não, mas recomendado em custos | `LEAD`, `CONVERSATION`, `VISIT`, `QUALIFIED_LEAD`, `APPOINTMENT`, `PURCHASE` |
| region | não | até 120 |
| currency | não (padrão `BRL`) | 3 letras. Só BRL pode ser público |
| source_url | não | começa com `http://` ou `https://` |
| source_kind | não (padrão `MARKET_RESEARCH`) | `MARKET_RESEARCH`, `OWN_CAMPAIGN`, `CLIENT_CAMPAIGN`, `BUSINESS_OWNER`, `MANUAL_ASSUMPTION` |
| origin_class | não (padrão `EXTERNAL_MARKET`) | `EXTERNAL_MARKET`, `MANUAL` |
| period_start, period_end | não | período coberto pelo dado |
| sample_size | não | inteiro positivo |
| methodology | não | até 1000 |
| confidence | não (padrão `LOW`) | `LOW`, `MEDIUM`, `HIGH` |
| lead_definition | não | até 300 |
| is_approximation | não | `sim` quando o dado é de um segmento relacionado |

Reimportar a mesma combinação de nicho, subnicho, métrica, plataforma, região, objetivo, tipo de conversão, modelo de negócio, fonte e período **atualiza** a referência (nova versão). Valor igual é ignorado.

## Métricas
| Código | Significado | Unidade | Preenche a calculadora? |
|---|---|---|---|
| CPL | custo por lead | R$ | sim |
| COST_PER_CONVERSATION | custo por conversa iniciada | R$ | sim |
| CPC | custo por clique/visita | R$ | sim (e-commerce) |
| CPA_PURCHASE | custo por compra | R$ | sim (e-commerce) |
| LEAD_TO_SALE | conversão global em venda | % | sim |
| ECOMMERCE_CONVERSION | visitas que compram | % | sim |
| QUALIFICATION_RATE, SCHEDULING_RATE, SHOW_RATE, CLOSE_RATE | etapas do funil (as 4 juntas substituem a global) | % | sim |
| AVG_TICKET | ticket médio | R$ | sim |
| CONTRIBUTION_MARGIN | margem de contribuição | % | sim |
| CONVERSION_DAYS | prazo de conversão | dias | sim |
| COST_PER_QUALIFIED_LEAD, COST_PER_APPOINTMENT, CAC, CPM, CTR, ROAS | referência de desempenho | R$, % (CTR) ou x (ROAS) | não |

## Prioridade sugerida
Para cada nicho: o custo de entrada (`CPL` ou `COST_PER_CONVERSATION`; `CPC`/`CPA_PURCHASE` em e-commerce) e uma conversão (`LEAD_TO_SALE` ou `ECOMMERCE_CONVERSION`) com o **mesmo** `conversion_type` do custo. Sem esse par a calculadora pede o valor manualmente.
