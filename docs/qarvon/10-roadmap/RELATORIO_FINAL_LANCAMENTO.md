# Relatório de prontidão — lançamento 04/01/2027 (posição em 27/12/2026)
## Homologação local (27/12)
Suíte de ponta a ponta em banco descartável: 314 verificações de navegador aprovadas, 47/47 telas estáticas sem problema, 40/40 testes de integração; 37 arquivos de teste SQL. Mesa comercial: 21/21 (ADMIN, vendas, anônimo, celular). Sem Google, Meta, e-mail ou login real; **falta o roteiro `HOMOLOGACAO.md` no app hospedado.**

## Atualização: identidade visual suspensa
A direção artística passou ao fundador (STATUS: SUSPENSO). Usar a identidade atual do sistema.

## Histórico: identidade reprovada
Deck, proposta diagramada, LPs, criativos e perfil **precisam ser refeitos** (ver STATUS, estado A REFAZER). Onde este relatório os cita como produzidos, vale esta nota. Até lá, usar a marca atual.

## Veredito
**Hoje: GO PARCIAL para abordagem consultiva manual; NO-GO para mídia paga e assinatura** até cumprir as condições.

| Etapa | Situação | Condição para GO |
|---|---|---|
| Oferta e preço | pronta para aprovação | custos, impostos e taxas reais |
| Diagnóstico→proposta no OS | testado localmente, não homologado | migration + deploy + teste na tela |
| Apresentação e roteiro | produzidos | revisão e roleplay |
| Contrato | minuta | revisão jurídica |
| Cobrança | pesquisa | escolher gateway |
| Aquisição | peças, LPs e plano | aprovar, publicar, testar lead sintético |
| Onboarding | documentos | ensaio |
| CRM white-label | não iniciado (trilha separada) | não bloqueia |

| Nicho | Call consultiva | Campanha B2B (ao gestor) | Campanha ao paciente |
|---|---|---|---|
| Cirurgia refrativa | GO PARCIAL | NO-GO até revisão e LP testada | BLOQUEADA |
| Esquadrias de alumínio | GO PARCIAL | NO-GO até LP testada | não se aplica |
| Cirurgia plástica | GO PARCIAL | NO-GO até revisão e LP testada | BLOQUEADA |
| Outros mercados (geral) | GO PARCIAL | NO-GO até LP testada | conforme regra do setor |

## Artefatos
`00-master` fontes · `01-brand` brandbook, logos, Instagram · `02-products` catálogo · `03-methodology` ACT · `04-intelligence` dossiês · `05-sales` playbook, objeções, mensagens, cartão, ficha · `06-materials` deck, módulos, proposta exemplo, planilha · `07-contracts` · `08-onboarding` · `09-acquisition` LPs, criativos, mídia · `10-roadmap` STATUS (159) e relatórios · `11-crm-interface`.

## Código e banco
Ver `CHANGELOG_EXECUCAO.md`. Uma migration nova: `20270117100000_commercial_records.sql` (**não aplicada**; detalhes em `docs/MIGRATIONS_PENDENTES.md`).

## Testes
typecheck e lint limpos; `npm run test` 1060 passaram, 41 pulados; build compila com as duas rotas novas; teste SQL da migration 8/8 em Postgres descartável. **Não testado:** aplicação hospedada, PPTX no PowerPoint/Canva, fórmulas da planilha.

## Tarefas manuais
Ver `PLANO_SPRINT.md`.

## Contingência
Ver `RISCO_E_CONTINGENCIA.md`: planilha + deck + registro no lead, sem depender do deploy.

## Janeiro (30 dias)
| Semana | Foco | Decisão no fim |
|---|---|---|
| 04–10/01 | 1ª rodada (R$ 300 por nicho aprovado), calls, registrar motivos | o que trava: lead, agenda ou proposta? |
| 11–17/01 | ajustar criativo/LP; atualizar dossiês com entrevistas | manter ou pausar nichos |
| 18–24/01 | 2ª rodada onde houver sinal; primeiro onboarding | preço e condição se sustentam? |
| 25–31/01 | consolidar CAC, comparecimento, fechamento | alocar fevereiro; teto de janeiro R$ 2.700 |

## Commits sugeridos (não executados)
1. `feat(comercial): diagnóstico, score, preço e proposta por lead` — lib/commercial, app/(app)/crm, app/api/commercial, permissions, types, migration, teste SQL
2. `feat(growth): vendas atendidas limitadas pela capacidade` — lib/growth/engine.ts
3. `docs(qarvon): materiais e status do lançamento` — docs/
