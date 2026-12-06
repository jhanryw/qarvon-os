# Qarvon OS — Design System

Referência visual: interface administrativa tradicional/moderna (Tailwind
CSS + shadcn/ui quando apropriado), identidade visual própria da Qarvon —
não mais referência ao Linear (decisão revista em `docs/DECISIONS.md`).

Implementação: tokens como CSS custom properties em `app/globals.css`,
consumidos via `@theme` do Tailwind v4 (CSS-first — sem `tailwind.config`
separado). **Modo escuro removido temporariamente** (só modo claro nesta
etapa) — decisão registrada em `docs/DECISIONS.md`, a reintroduzir quando
houver capacidade de garantir qualidade em todas as páginas.

## 1. Princípios

- Interface minimalista, alta densidade informacional
- Sidebar compacta e recolhível
- Bordas sutis, pouco uso de sombra, radius modesto (nunca "pill" em
  elementos de trabalho — inputs, linhas de tabela, cards)
- Cores neutras; accent reservado para ações e estados relevantes
- Tabelas compactas, filtros discretos
- Estados de carregamento, erro e ausência de dados sempre tratados
  explicitamente, nunca uma tela branca
- Acessível: foco visível, navegável por teclado

Evitar: cards grandes, gradiente decorativo, excesso de cor, espaço vazio
sem função, bordas muito arredondadas, animação sem propósito funcional.

## 2. Cor

### Neutros / identidade (único tema — claro)

| Token | Valor | Uso |
|---|---|---|
| `--color-background` | `#f9fafb` | fundo da aplicação |
| `--color-background-subtle` | `#f3f4f6` | fundo de área de conteúdo |
| `--color-surface` | `#ffffff` | cards, inputs, painéis |
| `--color-surface-hover` | `#f4f4f5` | hover em item de lista/menu |
| `--color-border` | `#e5e7eb` | borda padrão |
| `--color-border-subtle` | `#eef0f2` | borda discreta |
| `--color-foreground` | `#171717` | texto principal (grafite) |
| `--color-foreground-secondary` | `#52525b` | texto secundário |
| `--color-foreground-muted` | `#8b8b92` | metadado, placeholder |
| `--color-graphite` | `#171717` | fundo da sidebar |

### Accent (verde — identidade Qarvon)

| Token | Valor | Uso |
|---|---|---|
| `--color-accent` | `#1fc2a9` | destaques, gráficos, indicadores, estado ativo |
| `--color-accent-hover` | `#189e88` | hover de elementos em `accent` |
| `--color-accent-subtle` | `#e6f9f6` | fundo suave (badge, seleção) |
| `--color-accent-strong` | `#107c65` | botões principais (contraste) |
| `--color-accent-strong-hover` | `#0c6151` | hover do botão principal |

### Semântico (estado — usar com moderação, nunca decorativo)

| Token | Valor |
|---|---|
| `--color-success` | `#15803d` |
| `--color-success-subtle` | `#f0fdf4` |
| `--color-warning` | `#b45309` |
| `--color-warning-subtle` | `#fffbeb` |
| `--color-danger` | `#b91c1c` |
| `--color-danger-subtle` | `#fef2f2` |

## 3. Tipografia

Fonte: stack de sistema Apple-first, sem fonte externa —
`-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif`.

| Token | Tamanho | Uso |
|---|---|---|
| `--text-xs` | 12px / 16px | metadados, badges, timestamps |
| `--text-sm` | 13px / 18px | padrão de tabela/formulário (densidade) |
| `--text-base` | 14px / 20px | corpo padrão |
| `--text-lg` | 16px / 24px | título de card/seção |
| `--text-xl` | 20px / 28px | título de página |
| `--text-2xl` | 24px / 32px | raramente — números grandes de dashboard |

Peso: 400 (corpo), 500 (ênfase/label), 600 (título). Nunca 700+ fora de
números de dashboard.

## 4. Espaçamento

Escala do Tailwind padrão (base 4px), sem token customizado adicional —
usar diretamente `p-2`/`gap-3`/etc. Convenção de densidade: linhas de
tabela e itens de lista usam padding vertical `py-2` (8px), não `py-3`+;
cards de conteúdo usam `p-4`/`p-5`.

## 5. Borda e raio

| Token | Valor | Uso |
|---|---|---|
| `--radius-sm` | 4px | badge, input pequeno |
| `--radius-md` | 6px | botão, input, card |
| `--radius-lg` | 10px | modal, painel grande |

Borda: `1px solid var(--color-border)`. Nunca `border-2`+ em componente de
trabalho.

## 6. Sombra

Uso mínimo — só em elementos flutuantes sobre o conteúdo (dropdown,
modal, drawer), nunca em card estático na página.

```
--shadow-sm: 0 1px 2px rgb(0 0 0 / 0.04);
--shadow-md: 0 4px 12px rgb(0 0 0 / 0.08);
```

## 7. Componentes

`components/ui/` continua sendo a base (button, card, input, label,
select, sheet, textarea) — aplicar os tokens acima a cada um
progressivamente, sem reescrever a API dos componentes existentes
(`docs/DECISIONS.md` — não migrar para shadcn/ui nesta fase). Componentes
novos necessários na Fase 1 (tabela compacta reutilizável, badge de
status) seguem o mesmo padrão: função pura, props tipadas, sem
dependência de contexto global além do necessário.

## 8. Navegação

Sidebar recolhível, agrupada (`docs/specs/01-foundation.md` para a
estrutura exata de grupos/itens):

- **Área pessoal** — Visão geral, Minhas tarefas, Minha agenda
- **Operação** — Clientes, Tráfego pago, Produção, Calendário editorial
- **Gestão** — Comercial (CRM), Contratos, Financeiro
- **Sistema** — Configurações, Integrações, Usuários

Item de navegação só aparece quando o módulo correspondente existe
(nunca uma página vazia "em breve" — `CLAUDE.md` §3). Breadcrumbs quando
a profundidade de navegação justificar (ex.: dentro de um cliente
individual).

## 9. Logo

Arquivo oficial: `public/brand/qarvon-logo.png` (1000×500, fundo
transparente, wordmark "Qarvon" com "Qa" em cinza claro, "rv" em
verde-água e "on" em verde escuro).

- **Uso exclusivo sobre superfícies pretas ou suficientemente escuras**
  (ex.: `bg-graphite` da sidebar). Nunca sobre fundo claro/branco — o "Qa"
  claro fica ilegível.
- Nunca inverter, recolorir, esticar (sempre preservar proporção 2:1) ou
  recriar como texto genérico.
- Nenhum efeito (sombra, brilho, borda) — aplicar como está.
- A sidebar (`components/layout/sidebar.tsx`) já é uma superfície escura
  (`bg-graphite`) — não foi necessária uma área preta dedicada adicional
  nem um modo escuro geral do app só para acomodar a logo.
- Tamanho mínimo legível observado: ~24px de altura (estado recolhido da
  sidebar). Abaixo disso o arquivo atual perde nitidez — se um favicon
  precisar de um símbolo isolado menor, isso exige um arquivo dedicado
  (não resolvido nesta etapa; ver `docs/PROGRESS.md`).
