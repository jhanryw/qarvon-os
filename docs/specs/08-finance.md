# Spec 08 — Financeiro (Fase 7)

Status: requisitos registrados, correspondem ao M7-M11 do roadmap
anterior. Schema conceitual já documentado em `docs/DATABASE.md` (seções
M7-M11). Especificação de produto em `docs/PRODUCT.md` §14-19. Métricas
em `docs/METRICS.md` §24-36 ("FINANCEIRO"). Não implementado nesta
sessão — depende da estabilização do CRM e da fundação de clientes.

Pontos que exigem atenção especial na implementação (`CLAUDE.md` §4, §8):

- Nunca misturar verba de mídia dos clientes (Fase 2) com receita
  operacional da agência — são fluxos financeiros completamente
  diferentes, mesmo quando o cliente paga a verba através da agência.
- Regime de caixa (fluxo de caixa) e regime de competência (DRE) nunca
  se misturam automaticamente.
- Rentabilidade por cliente depende de custos corretamente atribuídos —
  não estimar com dados incompletos (mesmo princípio de CAC/LTV em
  `docs/METRICS.md` §35-36).
