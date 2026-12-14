# Executive Cockpit — versão 1 (Qarvon)

Rota `/cockpit`. Validado só com mocks, banco descartável e dados fictícios; **não validado na aplicação hospedada**.

## Implantação
1. Migrations pendentes na ordem de `../MIGRATIONS_PENDENTES.md`; a última é `20261215100000_executive_cockpit.sql`.
2. Conceder acesso (SQL, um sócio por vez):
   `insert into public.executive_access (profile_id, organization_id) select id, organization_id from public.profiles where email = '<e-mail>';`
3. Deploy. Conferir `/cockpit` com um sócio e que um ADMIN sem concessão é redirecionado.
4. Rollback: `supabase/maintenance/rollback_20261215100000.sql` (apaga as metas).

## Indicadores disponíveis
- Financeiro: caixa, receita recebida e reconhecida, MRR, resultado e margem operacional, despesas pagas, a receber, a pagar, vencidos, histórico de 6 meses.
- Comercial: leads, oportunidades abertas, pipeline (estimativa), propostas registradas, negócios, novos contratos, MRR vendido, conversão por coorte, sem movimentação (14 dias), motivos de perda.
- Clientes: ativos, internos, contratos a encerrar, alinhamentos em atraso, com recebível vencido.
- Tráfego: contas, desatualizadas, alertas críticos, desvios de orçamento e, por moeda, investimento, leads, conversas e compras.
- Produção: pendentes, atrasadas, captações e entregas em 7 dias, maior fila.
- Rotinas: última execução, último sucesso, erro e atraso.

## Indisponíveis e motivo
- Aguardando aprovação: etapas sem marcação formal.
- Propostas **enviadas**: não há registro de envio (exibido: registradas).
- Variação de saldos (caixa, a receber): não há snapshot histórico.
- Projeção de meta de saldo (caixa, MRR): sem base para ritmo.
- ERP Santtorini: fora do escopo.

## Regras adotadas (revisar)
- MRR: só a definição de contratos (`getMrr`), também no dashboard comercial (antes somava `client_services`).
- Novos contratos: por data de início, sem renovações e minutas.
- Sem movimentação: 14 dias sem atividade nem mudança de etapa.
- Atraso de rotina: Meta 3 h; diárias 26 h. Conta de anúncio desatualizada: 24 h.

## Reutilizado
Métricas financeiras, dashboard comercial e visão geral, tarefas, contratos a vencer, alinhamentos, métricas agregadas do Meta, alertas do Meta, `job_runs`, componentes `components/ui`.

## Arquivos
`lib/cockpit/*`, `app/(app)/cockpit/*`, `components/layout/sidebar.tsx`, `app/(app)/layout.tsx`, `lib/finance/metrics.ts`, `lib/crm-dashboard/queries.ts`, `app/(app)/crm/dashboard/page.tsx`, migration, rollback e teste de banco.

## Próxima versão
Snapshots diários (histórico de saldos), marcação de etapa de aprovação, envio de proposta, reconhecer/adiar alertas, limiares configuráveis, envio do briefing, interpretação por IA sobre `CockpitSnapshot`, ERP Santtorini.

## Capturas (dados fictícios; componente renderizado sem o menu lateral)
![desktop](cockpit-desktop-dados-ficticios.png)
![mobile](cockpit-mobile-dados-ficticios.png)
