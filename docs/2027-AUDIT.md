# Masterplan 2027 — Fase 01: Auditoria técnica

**Data:** 2026-12-13 · **Somente leitura:** nenhum código, banco, configuração ou dado foi alterado. Só foram criados os seis `docs/2027-*.md`.
**Repositórios:** Qarvon OS (`main`, `cb2173c`) e ERP Santtorini (`~/Downloads/erp`, `97c6131`, com alterações locais não commitadas, não tocadas).

## 0. Método e limites

- Qarvon OS: auditoria principal. Executado nesta data: `typecheck` e `lint` sem erros; `npm run test` 74 arquivos / **659 testes passando, 1 ignorado**; `npm audit --omit=dev`. `npm run build` não foi executado.
- ERP: leitura **dirigida** às fontes de indicadores, autenticação, jobs e segurança. Não é auditoria completa e os testes do ERP não foram rodados. Há auditorias anteriores em `erp/docs/auditoria-erp-santtorini.md` e `veredito-tecnico-erp-santtorini.md` (06/11/2026).
- Nenhum acesso a produção, VPS ou banco; nenhum `.env*` real lido. Migration versionada **não prova** que foi aplicada.
- Caminhos com prefixo `erp/` são do ERP; os demais, do Qarvon OS.
- Não auditados linha a linha: contratos (PDF/modelos), agenda/Google, CAPI, telas e acessibilidade.

## 1. Stack

| | Qarvon OS | ERP Santtorini |
|---|---|---|
| Framework | Next 16.3.4, React 19 | Next 14, React 18 |
| Validação / CSS | zod 4, Tailwind 4 | zod 3, Tailwind 3 |
| Banco | Supabase self-hosted próprio | Supabase (projeto compartilhado com outras aplicações, segundo `erp/docs/veredito-tecnico-erp-santtorini.md` §1.4) |
| Deploy | Docker `standalone` + EasyPanel (`Dockerfile`) | Docker + EasyPanel |
| Testes | Vitest | Vitest |
| CI | inexistente (sem `.github`) | inexistente |

## 2. Arquitetura (Qarvon OS)

- **Frontend:** App Router em `app/(app)/{dashboard,clientes,crm,trafego-pago,producao,agenda,contratos,financeiro,configuracoes}`; público `app/agendar/*`.
- **Backend:** server actions e camadas `lib/<módulo>/{queries,mutations,schemas,actions}.ts`; RPCs PL/pgSQL para operações atômicas; rotas em `app/api` (leads, OAuth Google, PDFs, jobs, health).
- **Banco:** 66 tabelas criadas por migrations em `supabase/migrations/`, todas com `enable row level security`; FKs compostas `(id, organization_id)`. Sem views e sem `pg_cron`.
- **Migrations:** 2026-09-03 a 2026-12-11. `docs/MIGRATIONS_PENDENTES.md` lista as que o proprietário ainda precisa aplicar; confirmar com `supabase/maintenance/04_diagnostico_migrations_pendentes.sql`.
- **Autenticação:** Supabase Auth; `proxy.ts` → `lib/supabase/middleware.ts`; `lib/auth/get-current-profile.ts` e `tenant-context.ts` derivam a organização no servidor.
- **Autorização:** RLS por `organization_id` via `current_profile_organization_id()`. Papéis `ADMIN`/`SALES`; `ADMIN` só é exigido em equipe, organização, agenda, diagnóstico e integrações (ver revisão de segurança).

## 3. Módulos

| Módulo | Existe | Onde | Lacunas para o cockpit |
|---|---|---|---|
| Clientes | cadastro, serviços, responsáveis, alinhamentos | `lib/clients/` | sem histórico de status para churn |
| Comercial | pipeline, histórico de estágio, propostas, deals, perdas | `lib/leads`, `lib/pipeline`, `lib/proposals`, `lib/crm-dashboard` | "qualificado" e "reunião" sem definição implementada |
| Financeiro | recebíveis, pagáveis, pagamentos parciais, DRE, MRR, caixa | `lib/finance/` | defeitos da §6 |
| Tráfego | Meta: estrutura, métricas diárias, verba, alertas, relatórios | `lib/meta-marketing/` | validação real pendente (`docs/PROGRESS.md`, "Pendências reais") |
| Produção | Kanban, histórico, calendário, roteiros, recorrência | `lib/production/` | SLA não definido |
| Agenda / Contratos | agendamento público, Google, contratos versionados | `lib/scheduling`, `lib/contracts` | — |

**ERP Santtorini:** vendas, estoque multi-local, DRE (`vw_dre_mensal`), `finance_entries`, CRM/Chatwoot, fiscal, marketplaces. Marketing é só lançamento manual (`marketing_costs`); não foi encontrada integração com API de anúncios.

## 4. Integrações, rotinas, logs e testes

**Integrações (Qarvon):** Meta Marketing API, Meta CAPI (`lib/integrations/meta`), Google Calendar, intake de leads por token, Resend opcional.

**Rotinas (Qarvon):** `POST /api/jobs/{meta-marketing-sync,financial-generation,production-recurrence}`, cada uma com segredo próprio comparado com `timingSafeEqual`. São apenas endpoints: o agendador é externo, e `docs/PROGRESS.md` registra que não havia agendador configurado. **Estado atual não verificado.**

**Rotinas (ERP):** `/api/jobs/*` com `CRON_SECRET`; `pg_cron` versionado para resumo diário e liquidação de pagamentos agendados.

**Monitoramento:** `/api/health` devolve `ok` fixo (não testa o banco); `lib/observability/performance-logging.ts` opcional; `sync_log` só para Meta. Não há registro de execução dos outros jobs, nem rastreamento de erros centralizado.

## 5. Relatórios e dashboards reutilizáveis

- `lib/dashboard-gerencial/queries.ts` já consolida financeiro, comercial e operação da Qarvon: é a **principal base do cockpit**.
- `lib/finance/metrics.ts`, `lib/crm-dashboard/queries.ts`, `lib/dashboard/queries.ts`.
- `lib/meta-marketing/{budget,results,conversations,alerts}.ts` e o construtor de relatórios.
- `meta_marketing_alerts` + RPC `record_meta_marketing_alerts`: padrão pronto de deduplicação e resolução.
- ERP: `vw_dre_mensal`, `getTodayRevenue` (`erp/src/lib/analytics/todayRevenue.ts`), `getAlerts` (`erp/src/lib/alerts/getAlerts.ts`), materialized views.

**A desenvolver:** API de snapshot no ERP, armazenamento de snapshots, central de alertas genérica, registro de execuções de jobs, telas do cockpit, briefing diário.

## 6. Problemas encontrados

Segurança: ver `2027-SECURITY-REVIEW.md`.

| # | Gravidade | Problema | Evidência | Confirmação |
|---|---|---|---|---|
| Q1 | Alta | Receita por categoria não soma: busca por nome e grava por id, ficando só a última linha | `lib/finance/metrics.ts:451` (`summarizeRevenueByCategory`) | **reproduzido** (teste temporário, removido: esperado 150, obtido 50) |
| Q2 | Alta | "Vencidas" somam o valor integral de títulos parcialmente pagos e incluem os que vencem hoje (`lte`) | `lib/finance/metrics.ts:242` e a função de pagáveis; telas usam `<` | código |
| Q3 | Alta | Saldo de caixa soma saldo inicial só de contas ativas, mas movimentos de todas | `lib/finance/metrics.ts:273` | código |
| Q4 | Média | MRR ignora `starts_at`/`ends_at`; contrato vencido e ainda `ACTIVE` conta. Não foi encontrada expiração automática | `lib/finance/metrics.ts:470` | código |
| Q5 | Média | "Hoje" e limites de período em UTC, ignorando `organizations.timezone` | `lib/dashboard-gerencial/queries.ts:82`, `lib/crm-dashboard/queries.ts:46`, `lib/production/indicators.ts`, telas do financeiro | código |
| Q6 | Média | Alertas de tráfego só são gravados/resolvidos quando alguém abre a página do cliente | único chamador: `app/(app)/trafego-pago/[clientId]/page.tsx:334` | código |
| Q7 | Média | Agregações sem proteção contra truncamento no dashboard comercial e no pipeline (o financeiro já usa `assertRowsNotTruncated`) | `lib/crm-dashboard/queries.ts`, `lib/dashboard/queries.ts` | código (risco) |
| Q8 | Baixa | DRE descarta em silêncio despesa sem categoria (receita sem categoria é sinalizada) | `lib/finance/metrics.ts:341` | código |
| E1 | Média | Alerta de queda de faturamento compara mês parcial com mês anterior inteiro (falso positivo no início do mês) | `erp/src/lib/alerts/getAlerts.ts:56-208` | código |
| E2 | Média | Alertas de prejuízo varrem todo o histórico sem paginação | mesmo arquivo | código (risco) |
| E3 | Média | `vw_dre_mensal` mais recente declara **não aplicada em produção**; definição vigente precisa ser confirmada | `erp/supabase/migrations/202611231100_*.sql` (cabeçalho) | arquivo |
| E4 | Média | Sem histórico de migrations no banco do ERP; schema base fora do versionamento | `erp/docs/veredito-tecnico-erp-santtorini.md` §1.2 | relatório de 06/11 |

**Dívidas:** ausência de CI; documentação desatualizada (`docs/METRICS.md` descreve fontes `activities`/`won_at` que o código não usa; `lib/meta-marketing/alerts.ts` diz que não há persistência, mas há); `lib/meta-marketing/types.ts` com interface sem uso (`docs/PROGRESS.md`).

## 7. Resumo executivo

A base do Qarvon OS é boa: multi-tenant no banco, métricas definidas, testes passando e um dashboard gerencial que já agrega o que o cockpit precisa. **Antes de consolidar números é preciso corrigir os que estão errados (Q1–Q5) e fechar os riscos de segurança**, em especial o do ERP (dados pessoais possivelmente expostos, situação atual não confirmada). O cockpit recomendado é um módulo no Qarvon OS que consome snapshots agregados do ERP, sem acesso cruzado a banco.

## 8. Mapa da infraestrutura

```
 Qarvon OS (Next 16)                         ERP Santtorini (Next 14)
  ├─ Supabase próprio (RLS por org)           ├─ Supabase (compartilhado)
  ├─ Meta Marketing API / CAPI                ├─ Nuvemshop · Mercado Livre · Shopee
  ├─ Google Calendar · intake de leads        ├─ Focus NFe · Chatwoot · n8n
  └─ /api/jobs/* ← agendador externo          └─ /api/jobs/* ← cron externo + pg_cron
                 (sem ligação entre os dois hoje)
```

Arquitetura, backlog, dependências, critérios de aceitação e próximo incremento: `2027-EXECUTIVE-COCKPIT-ARCHITECTURE.md` e `2027-IMPLEMENTATION-BACKLOG.md`.
