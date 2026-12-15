# C1 — Qarvon Growth Calculator (módulo interno)

Status: implementado e validado localmente (Postgres descartável, typecheck, lint, testes unitários, build). **Não validado na aplicação hospedada. Nada commitado.** Versão pública (`calculadora.qarvon.com`) **não implementada**.

## Arquitetura
- `lib/growth/engine.ts` — motor puro e determinístico (`growth-1.0.0`), sem IA, sem I/O, sem React. `computeProjection(assumptions)`, `computeScenarios`, `explainDifferences`. Reutilizável pela futura interface pública.
- `lib/growth/schema.ts` — validação de servidor (zod estrito): números finitos ≥ 0, taxas e margem em 0–1, CPL > 0, campos extras rejeitados.
- `lib/growth/benchmarks.ts` — catálogo de métricas, schema de referências, tipos.
- `lib/growth/actions.ts` — server actions. **Resultados são sempre recalculados no servidor** com o motor versionado (o cliente não envia resultados).
- `lib/growth/queries.ts` — leituras (RLS aplicada pelo banco).
- UI: `/growth` (calculadora, histórico, modo apresentação) e `/growth/benchmarks` (ADMIN). Menu "Growth".
- Migration `20261225100000_growth_calculator.sql` (+ `supabase/maintenance/rollback_20261225100000.sql`).

## Motor — definições
Funil: leads = mídia ÷ CPL → ×qualificação → ×agendamento → ×comparecimento → ×fechamento = vendas (expectativa matemática, fracionária; também "vendas inteiras prováveis" = piso e, no modo meta, "vendas inteiras necessárias" = teto de meta ÷ ticket).
- Modo meta: receita a gerar = meta incremental, ou (meta total − receita atual; se ≤ 0, "meta já atingida", investimento 0). Vendas = receita ÷ ticket; leads = vendas ÷ (produto das taxas); mídia = leads × CPL.
- Faturamento **contratado** = vendas × ticket. **Realizado** e **recebido** só existem se o usuário informar o percentual explícito (`realizedShare`, `receivedShare`); caso contrário "indisponível".
- CAC de mídia = mídia ÷ vendas. CAC completo estimado = (mídia + honorários + custos comerciais) ÷ vendas (indisponível se honorários ou custos comerciais não foram informados).
- ROAS = contratado ÷ mídia. Margem incremental = contratado × margem. Resultado após custos = margem − custo total de aquisição.
- Ponto de equilíbrio = custo de aquisição ÷ (ticket × margem) (esperado e inteiras). CPL máximo sustentável = CPL em que o resultado é zero com a mídia fixa: `mídia·k·ticket·margem ÷ (mídia + honorários + custos)`, k = produto das taxas.
- Capacidade: vendas exigidas (modo meta: inteiras necessárias) > capacidade → alerta `OVER_CAPACITY` e limite de receita pela capacidade. Prazo de conversão > 30 dias gera aviso de defasagem (informativo; não desloca valores).
- Gargalos: taxas do funil ordenadas da menor para a maior (indicador simples; não é diagnóstico causal).
- Dado ausente, taxa zero, divisão por zero → campo dependente `null` ("indisponível") e aviso; nunca zero inventado nem exceção.

## Cenários
Três conjuntos completos e editáveis (Conservador/Base/Otimista). Não há multiplicadores ocultos: "Copiar premissas do Base" apenas copia valores, que o usuário edita. A tela lista exatamente as premissas que diferem entre cenários.

## Benchmarks
`growth_benchmarks`: nicho, subnicho, plataforma, região, objetivo, período, métrica, valor, **definição da métrica, fonte (tipo + descrição), data, amostra, confiança**, flag `is_demo` (exibida como "FICTÍCIO"). Tipos de fonte: pesquisa de mercado, campanha própria, campanha de cliente, dado do empresário, premissa manual. **A biblioteca nasce vazia** (nenhuma média inventada). Escrita só por ADMIN via RPC; leitura ADMIN/SALES na própria organização. Preparado para, no futuro, derivar benchmarks das métricas reais de tráfego (`ad_metrics_daily`) — não implementado.

## Persistência e snapshots
`growth_simulations`: organização, usuário, lead (FK composta com `organization_id`), nicho/subnicho, modo, `engine_version`, premissas completas (3 cenários), resultados, **`benchmark_snapshot`** (cópia dos benchmarks usados no momento do salvamento), datas, origem de duplicação. Editar/arquivar um benchmark não altera simulações salvas; ao salvar novamente, referências já gravadas mantêm o valor original e só as novas são copiadas. Vínculo "lead ou oportunidade": no CRM atual a oportunidade é o próprio lead; não há vínculo com deals. Nenhum contrato, cobrança ou lançamento é gerado.

## Segurança
- RLS: simulações — ADMIN vê todas da organização; SALES só as próprias; PRODUCTION nada. Benchmarks — leitura ADMIN/SALES; sem escrita direta (privilégios revogados; só RPCs `SECURITY DEFINER` com `search_path` vazio). Organização sempre derivada do perfil do usuário autenticado.
- Permissões: `growth` (ADMIN, SALES) e `growth.benchmarks` (ADMIN). Usar a calculadora **não** concede acesso ao financeiro (SALES continua sem `finance`).
- Validação de servidor (zod + checks no banco). Lead de outra organização é recusado.

## Testes
- Unitários (`lib/growth/engine.test.ts`, `permissions.test.ts`): projeção por investimento (conta manual 500→200→100→70→14 vendas), inverso por meta, CAC, equilíbrio, margem, capacidade, meta total × incremental, premissas ausentes, taxas zero, cenários, validação de entradas, permissões.
- Banco (`supabase/tests/database/growth_calculator.sql`, 16 asserções): benchmark válido/ inválido, snapshot preservado após editar/arquivar e após novo salvamento, permissões ADMIN/SALES/PRODUCTION, escrita direta negada, duplicação, isolamento entre organizações, lead de outra organização.

## Limitações
- Interface não validada visualmente nem na aplicação hospedada.
- Realizado/recebido dependem de percentuais informados manualmente; não há cronograma por mês (o prazo de conversão é só informativo).
- Modelo mensal estático: sem sazonalidade, saturação de audiência ou variação de CPL com escala.
- Resultados guardados são os do motor da época (`engine_version`); não são recalculados automaticamente quando o motor mudar.
- Sem edição/exclusão de simulações além de salvar/duplicar; sem exportação PDF (apresentação em tela).

## Próximo incremento sugerido
Pré-preencher premissas com métricas reais do OS (CPL/qualificação/agendamento/fechamento por nicho via `forms_acquisition`) como benchmarks "campanhas próprias" — antes da versão pública.
