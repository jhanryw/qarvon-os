# Spec 01 — Fundação (Fase 1)

Status: implementado nesta sessão (auth/multi-tenant já existiam;
navegação e design tokens são novos). Ver `docs/PROGRESS.md`.

## 1. Auth, organização, RLS

Já implementado (M0 do roadmap anterior) e preservado sem alteração:
`organizations`, `profiles`, RLS, bootstrap manual de usuário
(`supabase/BOOTSTRAP.md`). Nenhuma mudança nesta fase.

## 2. Design tokens

Ver `docs/DESIGN_SYSTEM.md` para a definição completa. Implementação:
CSS custom properties em `app/globals.css`, consumidas via `@theme`
(Tailwind v4). Dark mode via `data-theme="dark"` na raiz do documento,
alternável e persistido (local storage ou cookie — decidir na
implementação, sem adicionar dependência nova).

## 3. Navegação

Sidebar recolhível (estado persistido), substituindo a lista fixa de 4
itens atual. Estrutura de grupos:

- **Área pessoal** — Visão geral (`/dashboard`), Minhas tarefas*, Minha
  agenda*
- **Operação** — Clientes (`/clientes`), Tráfego pago*, Produção*,
  Calendário editorial*
- **Gestão** — Comercial (`/crm/pipeline`), Contratos*, Financeiro
  (`/financeiro`)
- **Sistema** — Configurações (`/configuracoes`), Integrações*,
  Usuários*

Itens marcados `*` só aparecem quando o módulo existir (nunca placeholder
vazio, `CLAUDE.md` §3) — nesta fase, a sidebar mostra apenas: Visão
geral, Clientes, Comercial, Financeiro, Configurações.

## 4. Critério de conclusão

Usuário autenticado vê a sidebar nova, recolhível, com dark mode
funcional, sem regressão nas páginas existentes (CRM, Configurações,
Financeiro).
