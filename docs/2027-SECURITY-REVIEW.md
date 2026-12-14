# Masterplan 2027 — Revisão de segurança

**Data:** 2026-12-13 · Revisão estática. Nada foi explorado nem testado contra produção.

## 1. ERP Santtorini — verificar primeiro

Fonte: `erp/docs/veredito-tecnico-erp-santtorini.md` (consultas reais de **06/11/2026**):

- **ERP-S1 (crítico):** 46 tabelas de `public` sem RLS, com SELECT/INSERT para `anon`, inclusive endereços e métricas de clientes.
- **ERP-S2 (crítico):** funções `SECURITY DEFINER` de estoque/produto/financeiro executáveis por `anon`/`authenticated`.
- **ERP-S3 (alto):** policies `USING (true)` em 7 tabelas (ver também `erp/docs/rls-open-policies-remediation-plan.md`).

**Situação atual: desconhecida.** Há scripts de preparação (`erp/docs/sql/snapshot-permissoes-antes-da-correcao.sql`, `diagnostico-seguranca-lote*.sql`), mas não encontrei nas migrations posteriores uma correção versionada. Pode ter sido aplicada manualmente. **Ação:** rodar as consultas S01/S02 do snapshot e comparar.

## 2. Qarvon OS

| # | Gravidade | Achado | Evidência | Recomendação |
|---|---|---|---|---|
| S1 | **Alta** | Usuário desativado continua com acesso pela API REST enquanto a sessão for válida/renovável: a função de tenant não verifica `active`, e a desativação não bane o usuário no Auth. A aplicação bloqueia; o RLS não | `supabase/migrations/20260903120300_enable_rls.sql:5-18` (não redefinida depois); `lib/team/` sem `ban`/`signOut` | migration: `and active` na função; banir no Auth ao desativar |
| S2 | **Alta** | `next` com avisos críticos (inclui RCE na otimização de imagem; o app usa `next/image`). Também `sharp`, `zod`, `source-map-js`. Total: 1 crítico, 3 altos. Explorabilidade não avaliada | `npm audit --omit=dev` | atualizar Next/zod/sharp em tarefa própria, com testes e build |
| S3 | Média | Qualquer membro ativo, inclusive `SALES`, lê e escreve financeiro e contratos: RLS só filtra por organização | ex.: `20261207100100_create_receivables.sql` (policies de insert/update) | decidir matriz de papéis (decisão D5) antes do cockpit |
| S4 | Baixa | 7 funções concedidas a `anon` (agendamento público por token) — intencional | `20261206120700_*`, `20261206120800_*` | manter; considerar limite de requisições |
| S5 | Baixa | Jobs com `service_role` varrem todas as organizações; segredo vazado afeta todas | `app/api/jobs/*` | manter segredos distintos e rotacionáveis |
| S6 | Info | pgTAP não validado em instância real | `docs/PROGRESS.md` "Pendências reais" (pode estar desatualizado) | rodar em Postgres descartável |
| ERP-S4 | Média | Quase todo acesso usa `service_role`: isolamento depende de cada consulta filtrar `company_id` | `erp/src/lib/alerts/getAlerts.ts`, auditoria de 06/11 | a API do cockpit deve resolver a empresa pelo segredo, nunca por parâmetro |

**Pontos bons:** RLS em todas as 66 tabelas do Qarvon; FKs compostas; segredos de integração cifrados; segredos de job em tempo constante; organização nunca vem do cliente.

## 3. Requisitos de segurança do cockpit

1. Sem conexão de banco, `service_role` ou usuário compartilhado entre as empresas.
2. ERP expõe só leitura, agregada, **sem dados pessoais**; segredo Bearer próprio (não reutilizar `CRON_SECRET`), ≥32 bytes, comparado em tempo constante, rotacionável.
3. Acesso ao cockpit por lista explícita de usuários, verificada no RLS (não apenas na tela).
4. Snapshot validado por schema (zod); texto vindo do ERP é tratado como dado.
5. Logs sem payload, segredo ou header.
6. IA (se houver) só lê snapshots já calculados; nunca calcula indicador nem escreve.

## 4. Atualização — 2026-12-13

| Achado | Estado |
|---|---|
| S1 usuário inativo | **Corrigido no código; só vale em produção após a migration `20261213100000`.** RLS exige `active`; próprio profile continua legível; 4 RPCs passaram a checar `active`; desativar bane no Auth (reativar remove). Testado em Postgres local descartável (13/13) |
| S2 dependências | **Corrigido no repositório:** `next` 16.4.6, `zod` 4.6.7, `sharp` 0.35.6, `source-map-js` 1.3.0; `npm audit --omit=dev` = 0. Vale após deploy |
| S3 `SALES` no financeiro | **Aberto.** Decidido (D5), não implementado (B13) |
| ERP-S1 a S3 | **Aberto, não verificado.** ERP não alterado |

**Riscos residuais de S1:** um access token já emitido continua sendo um JWT válido até expirar, mas o RLS e as RPCs passam a negar dados. Usuários desativados **antes** deste deploy não estão banidos no Auth (o RLS já os bloqueia; salvar novamente em Equipe aplica o banimento). Link público de agendamento de um vendedor desativado continua aceitando reservas (B29).

## 5. Atualização — Fase 02 (2026-12-13)

| Achado | Estado |
|---|---|
| S3 `SALES` no financeiro | **Corrigido no código; vale após `20261214100100`.** RLS restritiva + triggers de escrita; testado em Postgres descartável |
| Dependências | produção: 0; desenvolvimento: 2 pacotes com alerta (B30) |

Camadas: **autenticação** (Supabase Auth e bloqueio de inativos), **isolamento por organização** (policies `*_own_org`), **autorização por módulo** (policies `role_*`, triggers `enforce_role_write`, `lib/auth/permissions.ts`).

Limites: funções `SECURITY DEFINER` de leitura não são cobertas pelas policies (as revisadas não devolvem dados financeiros a não-`ADMIN`); rotas e ações que usam `service_role` dependem da checagem no servidor; o teste de banco simula o Supabase e não substitui a verificação na VPS via API.
