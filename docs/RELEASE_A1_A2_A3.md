# Release A1 + A2 + A3 (financeiro e clientes)

Commit: `feat(finance,clients): audited corrections, client lifecycle and cash reconciliation`.

## Pré-requisitos
1. Backup do banco do Supabase (proprietário) antes de qualquer migration.
2. Migrations anteriores do financeiro já aplicadas (`20261216100000`, `20261216100100`, `20261217100000`, `20261218100000`; ver `MIGRATIONS_PENDENTES.md`).
3. **Migrations antes do deploy.** O código novo consulta colunas novas (`clients.archived_at`, `relationship_ended_at`) e RPCs novas: sem elas, `/clientes`, o LTV da carteira e as correções de lançamento falham.

## Ordem das migrations (SQL Editor, parar no primeiro erro)
1. `20261219100000_financial_entry_corrections.sql` (A1)
2. `20261220100000_client_lifecycle.sql` (A2)
3. `20261221100000_cash_reconciliation.sql` (A3) — `alter type ... add value`: rodar sozinha, fora de bloco de transação.
Rollbacks: `supabase/maintenance/rollback_<versão>.sql`, na ordem inversa.

## Compatibilidade código publicado × banco migrado
- Edição de lançamento, estorno, pagamento, cancelamento, listagens, financeiro, LTV: compatíveis (policies e colunas existentes intactas; colunas novas apenas adicionadas).
- **Única incompatibilidade:** o código antigo exclui cliente por DELETE direto, e a policy foi removida (A2). Entre aplicar a migration 2 e concluir o deploy, "Excluir cliente" na versão antiga não exclui (falha silenciosa, 0 linhas). Efeito: nenhuma perda de dados.
- Janela: não exige manutenção. Aplicar as 3 migrations e disparar o push em seguida (minutos); evitar excluir clientes nesse intervalo.
- Código novo sobre banco antigo: quebra (ver pré-requisito 3).

## Smoke tests de produção (ADMIN)
1. `/financeiro/lancamentos`: editar um lançamento de teste com motivo; ver valor/descrição alterados.
2. Corrigir conta e data de uma liquidação de teste; saldo total em `/financeiro/caixa` não muda.
3. Estornar, cancelar e excluir lançamentos de teste (excluir só sem pagamento). Lançamento de contrato/recorrência: valor travado.
4. Cliente de teste: Encerrar → Arquivar (some da lista; aparece em "Arquivados") → Restaurar → Reabrir. Excluir cliente com financeiro: mostra dependências e bloqueia. Excluir cliente fictício sem dependências: remove.
5. `/financeiro/caixa`: tabela por conta e total; conferir saldo informado: divergência registrada e nenhum lançamento criado.
6. SALES/PRODUCTION: sem acesso às ações (RPCs retornam proibido).
7. Dashboard/Cockpit e LTV da carteira carregam sem erro.
8. Remover os dados de teste ao final (clientes e lançamentos criados para o smoke).

## Rollback
Reverter o deploy; rodar os rollbacks na ordem inversa (3, 2, 1). O de A2 recria a policy de DELETE de clientes; o de A3 mantém o valor `RESERVE` no enum (não removível).
