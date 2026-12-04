# Qarvon OS — Design System

Referência visual: [Linear](https://linear.app) — organização visual,
densidade, minimalismo. Não copiamos marca, logotipo ou código
proprietário, só os princípios (`CLAUDE.md` raiz, instruções da sessão).
Decisão de não adotar shadcn/ui nesta fase: `docs/DECISIONS.md`.

Implementação: tokens como CSS custom properties em `app/globals.css`,
consumidos via `@theme` do Tailwind v4 (CSS-first — sem `tailwind.config`
separado). Dark mode via atributo `data-theme="dark"` na raiz.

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

### Neutros (escala 50→950, usada para texto, fundo, borda)

| Token | Light | Dark |
|---|---|---|
| `--color-bg` | `#ffffff` | `#0a0a0b` |
| `--color-bg-subtle` | `#fafafa` | `#121214` |
| `--color-surface` | `#ffffff` | `#18181b` |
| `--color-surface-hover` | `#f4f4f5` | `#1f1f23` |
| `--color-border` | `#e4e4e7` | `#27272a` |
| `--color-border-subtle` | `#f0f0f1` | `#1f1f23` |
| `--color-text` | `#18181b` | `#fafafa` |
| `--color-text-secondary` | `#52525b` | `#a1a1aa` |
| `--color-text-muted` | `#a1a1aa` | `#71717a` |

### Accent (azul — ações, links, estado ativo/selecionado)

| Token | Light | Dark |
|---|---|---|
| `--color-accent` | `#3b5fe3` | `#5b7cf0` |
| `--color-accent-hover` | `#2f4bc4` | `#7792f3` |
| `--color-accent-subtle` | `#eef1fd` | `#1b2340` |

### Semântico (estado — usar com moderação, nunca decorativo)

| Token | Light | Dark |
|---|---|---|
| `--color-success` | `#15803d` | `#4ade80` |
| `--color-success-subtle` | `#f0fdf4` | `#14271b` |
| `--color-warning` | `#b45309` | `#fbbf24` |
| `--color-warning-subtle` | `#fffbeb` | `#2a2110` |
| `--color-danger` | `#b91c1c` | `#f87171` |
| `--color-danger-subtle` | `#fef2f2` | `#2a1515` |

## 3. Tipografia

Fonte: `system-ui` stack atual (sem instalar fonte nova nesta fase —
revisitar apenas se houver necessidade visual concreta).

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
