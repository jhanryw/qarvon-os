# Estabilização 2027 — progresso (retomável)

Fonte: prompt master de 17/12/2026. Estado: **fase 1 (auditoria) iniciada; nenhuma mudança de código funcional ainda.**

## Achados verificados no código (não confundir com causa raiz em produção)
| # | Sintoma | Evidência no código | Status |
|---|---|---|---|
| 1 | "Falha ao consultar clientes" (visão geral) | `lib/clients/queries.ts:38` filtra `archived_at`, coluna criada só em `20261220100000_client_lifecycle`. Outras queries de clientes (finance/production/contracts) selecionam colunas simples. | **Hipótese forte**: migration 20261220 não aplicada. Confirmar com `supabase/maintenance/08_diagnostico_schema_2027.sql` (linha 10) |
| 2 | Notificações mobile quebra | `app/(app)/notificacoes/page.tsx` consulta `notifications`/`push_deliveries` (migration `20261231100000`); sem tratamento de erro → error boundary. | **Hipótese forte**: migration 21 pendente. Id 145 335 8757 não é correlacionável sem logs |
| 3 | Verba / performance "migration ausente" | Tabelas em `20261229100000` e `20261230100000` | Diagnóstico linhas 19–20 |
| 4 | Domínio de Forms | Código usa `PUBLIC_FORMS_HOST`, padrão **`form.qarvon.com`** (`lib/public-forms/host-routing.ts`). O "form.carvon.com" informado provavelmente é erro de digitação. Roteamento por host na MESMA app (sem novo serviço). Exige: env `PUBLIC_FORMS_HOST`, domínio adicionado ao mesmo serviço no EasyPanel, DNS A/CNAME → VPS, SSL. Forms exige migrations 12–14. | Config externa pendente |
| 5 | "Bootstrap MD" | Não é credencial de ambiente: é `supabase/BOOTSTRAP.md`, procedimento de criar token em `integration_credentials` (hash com `INTEGRATION_TOKEN_PEPPER`) usado só pelo `POST /api/integrations/leads` da LP comercial. Não bloqueia Forms nativo. | Verificado |
| 6 | Dados QA | `docs/PROGRESS.md:752` documenta leads "QA Teste …" criados em teste manual contra o banco real. | Mecanismo parcialmente evidenciado |
| 7 | Health check | `app/api/health/route.ts` retorna `ok` fixo (liveness apenas). | Confirmado; readiness pendente |

## Entregue nesta etapa
- `supabase/maintenance/08_diagnostico_schema_2027.sql` (somente leitura).

## Não iniciado (honestamente)
Cleanup QA (preview/aprovado), guarda de ambiente, reestruturação de Clientes/Financeiro/Calculadora/Tráfego/Configurações/Cockpit, timeout Meta, Google Calendar, Santtorini, runbook. Cada um é uma etapa própria.

## Próximo passo
Usuário roda o SQL 08 e devolve o resultado; a partir dele define-se a ordem de migrations e se há bug de código além do schema.
