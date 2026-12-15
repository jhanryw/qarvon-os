# A2 (ciclo de vida do cliente) e A3 (caixa e conferência) — local; não validado na VPS

## A2 — migration `20261220100000_client_lifecycle.sql`
- `clients`: `archived_at/by`, `relationship_ended_at`, `end_reason`. `client_lifecycle_events` (trilha, sem FK ao cliente).
- RPCs (ADMIN, motivo obrigatório): `set_client_lifecycle` (CLOSE, REOPEN, ARCHIVE, RESTORE), `client_deletion_impact` (conta linhas em todas as FKs que apontam para `clients`), `delete_client_permanently` (SECURITY DEFINER; bloqueia se houver qualquer dependência, exceto atribuição de responsável).
- A policy `clients_delete_own_org` foi removida: exclusão direta pela API deixa de existir. O fluxo antigo (`deleteClient`, botão, ações) foi retirado.
- Arquivar exige cliente não ativo (encerrar ou pausar antes). Encerrado/arquivado continua em churn, LTV e permanência; a data de encerramento registrada passa a ser o fim da permanência. Lista de clientes oculta arquivados (filtro "Arquivados").
- Contratos assinados e registros financeiros nunca são apagados em cascata: bloqueiam a exclusão.

## A3 — migration `20261221100000_cash_reconciliation.sql`
- Tipo de conta `RESERVE` (reserva financeira). `account_reconciliations`: sistema × informado, diferença calculada, histórico imutável, ADMIN.
- Página `/financeiro/caixa`: roteiro para iniciar em 01/01/2027, abertura, recebimentos, pagamentos, transferências, saldo por conta e total, caixa projetado, conferência manual. A divergência só é registrada; nenhum lançamento é criado.
- Reutiliza `accountBalances` (agora `accountBreakdown` separa os componentes; teste garante soma = saldo) e `getCashFlow` (`projectedCash` extraído, usado também no Fluxo).

## Validação (local, Postgres descartável via `supabase/tests/harness/run.sh`)
- Todas as migrations aplicam em ordem; rollback e reaplicação das três (A1, A2, A3) sem erro.
- Suíte de banco completa (21 arquivos): sem falha nos arquivos desta release. `close_lead_functions.sql` foi atualizado para a assinatura atual de `close_lead_won` (7 argumentos); 22/22.
- Falhas pré-existentes, fora desta release: 1 asserção em `pipeline_isolation.sql` e 1 em `pipeline_rpc.sql` esperam que DELETE em `lead_stage_history` seja bloqueado, mas a migration `20261209140000` (anterior) criou essa policy de propósito. Testes desatualizados; não alterados aqui.
- Aplicar na VPS na ordem: 20261219100000, 20261220100000, 20261221100000, depois do deploy do código correspondente.
- Veredito: local READY; produção NOT READY até aplicação e testes do proprietário.
