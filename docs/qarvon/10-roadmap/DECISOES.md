# Decisões desta execução (27/12/2026)
| # | Decisão | Motivo | Reverter |
|---|---|---|---|
| 1 | Tabela `commercial_records` versionada, só via RPC | `proposals` não guarda diagnóstico nem snapshot; histórico imutável | drop da função e da tabela |
| 2 | Preço, custo e margem (DEAL) só ADMIN | dado sensível | `lib/auth/permissions.ts` + política |
| 3 | PDF só autenticado, sem link público | evitar vazamento | — |
| 4 | `served*` no motor growth sem mudar campos antigos | preservar snapshots e relatórios | — |
| 5 | Logo e tema do OS não alterados | exige aprovação | — |
| 6 | Sem dependência nova no app | simplicidade | — |
| 7 | Plano Diretor e Prompt Master **movidos** da raiz para `00-master/` | taxonomia da seção 15 | mover de volta |
| 8 | Nichos como arquivos, não enum | expansão horizontal | — |

**Aguardam o fundador:** rota de logo (recomendada B); gateway; hipóteses marcadas na minuta; publicação de LPs e perfis; anúncios.

## Identidade visual (27/12, noite)
- Identidade v1 reprovada pelo fundador e removida das pastas ativas; cópia em `artifacts/backup-identidade-v1-2026-12-27/` (fora do Git), com manifesto SHA-256.
- Nova referência: `01-brand/referencia/referencia-aprovada.png`. Nada em massa antes da aprovação da 1ª entrega.
- Vidro será produzido externamente; não gerar 3D por código.
- Logo em produção (`public/brand/`) inalterada.

## Identidade visual suspensa (27/12)
- A 1ª entrega de `01-brand/entrega-1/` não foi aprovada. Criação de identidade, logo, brandbook, criativos, Instagram e diagramação está **suspensa**; o fundador fará a direção artística fora daqui e fornecerá os ativos.
- Nenhuma nova exclusão. Backups mantidos.
- Até lá vale a identidade atual do sistema (tela e PDF de proposta).
