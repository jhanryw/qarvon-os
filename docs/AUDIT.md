# Qarvon OS — Auditoria (2026-12-04)

Auditoria objetiva do estado do repositório antes da reestruturação para
Qarvon OS 2.0 (gestão operacional completa da agência). Ver
`docs/DECISIONS.md` para as decisões tomadas a partir deste diagnóstico e
`docs/PROGRESS.md` para o estado de execução.

## 1. Estado geral

O projeto está **funcional e bem construído**, não um esqueleto. A
implementação original (CRM + Financeiro) seguiu rigorosamente as próprias
regras de `CLAUDE.md`: RLS em todas as tabelas de negócio, FKs compostas
tenant-safe, histórico imutável (`lead_stage_history`), valores monetários em
`numeric`, secrets nunca expostos ao frontend, testes cobrindo regras de
negócio. Não há necessidade de reescrever nada do que existe — a base é
sólida e será estendida, não substituída.

- **Stack confirmada**: Next.js 16.3.4, React 19.2.8, TypeScript 5,
  Tailwind CSS 4, Zod 4, `@supabase/supabase-js` + `@supabase/ssr`,
  `@dnd-kit/*`, Vitest 5. Nenhuma dependência redundante encontrada.
  Mantida sem alteração (`docs/ARCHITECTURE.md`).
- **Migrations**: 37 arquivos em `supabase/migrations/`, cobrindo
  organizations/profiles/RLS (M0), leads/lead_sources (M1), pipelines/
  pipeline_stages/lead_stage_history (M2.1), intake público de leads
  (lead_submissions, lead_attribution, integration_credentials), RPCs de
  mudança de estágio e fechamento (deals, lost_reasons,
  close_lead_won/lost), e integração Meta Conversions API
  (meta_integrations, meta_integration_secrets, conversion_events).
- **Testes**: 25 arquivos TypeScript (Vitest) + 6 arquivos SQL
  (`supabase/tests/database/`). Baseline executado nesta sessão:
  `npm run typecheck` limpo, `npm run lint` limpo, `npm run test` → **292
  testes passando, 1 skipped** (26 arquivos de teste TS confirmados,
  número levemente diferente da estimativa prévia de 26 — na prática 25
  arquivos `.test.ts`).
- **`types/database.ts`**: contrário ao registrado em
  `20260904_docs_m21_homologation` (dívida de regeneração), os tipos
  **já estão sincronizados** — todas as tabelas/funções atuais
  (`pipelines`, `deals`, `meta_integrations` etc.) estão presentes. A
  dívida foi paga em commit posterior; não é mais uma pendência.

## 2. Alterações locais não commitadas (preservadas, não revertidas)

5 arquivos com mudanças não commitadas no início desta sessão:

- `app/api/integrations/leads/route.ts` — log de diagnóstico temporário
  (boolean apenas, sem vazar valor/tamanho do pepper) investigando
  configuração de env em runtime. **Pendência do usuário**: remover depois
  de confirmado estável (comentário já indica isso no próprio código).
- `lib/errors.ts` — nova função `logSupabaseError()` (loga code/message/
  details/hint do Postgres antes do `AppError` esconder a causa).
- `lib/pipeline/queries.ts` — passou a chamar `logSupabaseError()` em todos
  os pontos de erro do módulo de pipeline.
- `.claude/launch.json` — adiciona config de preview para o repositório
  separado `lp-qarvon` (formulário/LP).
- Nenhuma dessas mudanças foi revertida ou alterada nesta sessão.

## 3. Segurança

- Nenhuma credencial, chave ou segredo real encontrado versionado no
  repositório (`.env.example` é apenas template vazio; busca por padrões de
  chave/token/PEM não encontrou ocorrências fora do template).
- `SUPABASE_SERVICE_ROLE_KEY`, `INTEGRATION_TOKEN_PEPPER` e
  `META_TOKEN_ENCRYPTION_KEY` são usadas apenas server-side; nenhuma delas
  tem prefixo `NEXT_PUBLIC_`.
- Tokens de integração são armazenados como hash (HMAC + pepper), nunca em
  texto puro; o access token da Meta CAPI é cifrado com `pgcrypto`
  (`pgp_sym_encrypt`), nunca em texto puro no banco.
- RLS habilitada em todas as tabelas de negócio; `lead_stage_history` é
  somente-leitura para `authenticated` (escrita só via função transacional
  server-side) — impede fabricação de histórico pelo client.
- `proxy.ts` exclui corretamente `api/integrations/*` e `api/health` do
  fluxo de sessão Supabase (autenticação própria via Bearer/sem auth).

## 4. Funcionalidades implementadas vs. placeholders

| Área | Estado |
|---|---|
| Auth (login, RLS, tenant context, bootstrap manual de profile) | Implementado |
| CRM — cadastro/edição/listagem de leads, filtros, paginação | Implementado |
| CRM — Kanban (pipeline), drag-and-drop, mudança de estágio com histórico | Implementado |
| CRM — fechamento WON/LOST com motivo, deals | Implementado |
| Intake público de leads (Bearer token, LP externa) | Implementado |
| Meta Conversions API (CAPI) — envio de conversão no fechamento WON | Implementado |
| Configurações — pipeline (editor de estágios), integração Meta CAPI | Implementado |
| **Financeiro** | Placeholder (`"Módulo financeiro será desenvolvido após..."`) |
| **Meta Marketing API** (leitura de campanhas/métricas) | Inexistente |
| **Gestão de clientes** | Inexistente |
| Design system / tokens formais | Inexistente (Tailwind utilitário direto, sem tokens) |
| Sidebar | Fixa, não recolhível, 4 itens, sem agrupamento |

## 5. Conflitos entre documentação antiga e o novo direcionamento

A documentação anterior (`VISION.md`, `PRODUCT.md`, `ROADMAP.md`) definia o
escopo como **exclusivamente CRM + Financeiro**, com proibição explícita de
"gestão operacional de clientes" fora do roadmap. O novo direcionamento
(este documento e `docs/DECISIONS.md`) **substitui essa visão**: Qarvon OS
2.0 é um sistema de gestão operacional completo da agência, com clientes
como entidade central, e CRM/Financeiro como módulos entre outros
(Fases 4 e 7 do novo roadmap). Os documentos de produto/arquitetura/roadmap
foram atualizados nesta sessão para refletir isso — ver changelog em
`docs/DECISIONS.md`.

Nenhum código do CRM/Financeiro existente precisou ser descartado por esse
motivo: a mudança é de escopo do produto, não de arquitetura técnica.

## 6. Infraestrutura

- Supabase anterior (Santtorini) foi removido do EasyPanel; não deve ser
  acessado (regra já respeitada — nenhuma credencial antiga encontrada no
  repo).
- Nova instância Supabase está sendo provisionada em paralelo. O
  desenvolvimento desta sessão **não depende** dela: migrations, tipos,
  schemas, componentes e lógica de domínio foram desenvolvidos e testados
  localmente (fixtures/mocks isolados, nunca um banco paralelo).
- Nenhuma alteração foi feita na VPS/EasyPanel nesta sessão (fora do
  escopo autorizado).

## 7. Conclusão

Base técnica sólida, sem dívidas de segurança, sem código morto relevante,
sem necessidade de reescrita. A sessão prossegue com: atualização de
documentação (Etapa A), fundação visual (Etapa B), gestão de clientes
(Etapa C) e fundação da Marketing API (Etapa D), nessa ordem, conforme
`docs/ROADMAP.md` e `docs/PROGRESS.md`.
