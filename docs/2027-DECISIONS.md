# Masterplan 2027 — Decisões

**Aprovadas em 2026-12-13** (texto oficial em `docs/DECISIONS.md`).

| ID | Decisão aprovada | Implementação |
|---|---|---|
| D1 | Cockpit é módulo privado do Qarvon OS | não iniciada |
| D2 | Guardar agregados da Santtorini, só via API, sem dados pessoais | não iniciada |
| D3 | Dois sócios, permissão executiva própria, independente de `ADMIN`, com RLS | B14 |
| D4 | Santtorini como conta interna, sem MRR/receita/inadimplência | B21; o schema não tem classificação de conta interna. `computeMrr` já aceita exclusão por cliente |
| D5 | `SALES` sem financeiro, contratos completos e indicadores executivos | B13; **hoje o acesso ainda existe** |
| D6 | Conta inativa compõe o saldo e não recebe movimentação | implementada (código + migration `20261213100000`) |
| D7 | Briefing só no Cockpit | B19 |

D4 foi decidida como conta interna com tráfego no Qarvon OS; substitui a recomendação anterior de exibir só custo manual caso a Qarvon não gerenciasse a conta.

## Premissas

- Indicadores determinísticos; IA opcional e somente leitura.
- Nenhum total consolidado entre empresas.
- Integração por API versionada, sem acesso cruzado a banco.
- Informação ausente é exibida como indisponível, nunca estimada.
