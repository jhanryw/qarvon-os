# A1 — Validação da correção de lançamentos (local; não é validação de produção)

Ambiente: Postgres 17 local descartável (`supabase/tests/harness/run.sh`), com stubs de `auth`/papéis Supabase e shim de pgTAP. Todas as migrations do repositório aplicadas em ordem, sem erro. Nenhum dado real.

## Resultado
- `financial_entry_corrections.sql`: 10/10. `financial_entry_corrections_scenarios.sql`: 27/27.
- Rollback (`supabase/maintenance/rollback_20261219100000.sql`) e reaplicação: sem erro; testes repetidos 0 falhas.
- `anon` sem execute em nenhuma RPC; `authenticated` só com SELECT/INSERT na trilha (RLS ADMIN por organização).

## Defeitos encontrados e corrigidos
1. `correct_entry_payment` usava `FOR UPDATE` em pagamentos (sem policy de UPDATE para o papel → 0 linhas): agora trava o título.
2. `remove_financial_entry` registrava a exclusão sem excluir (não há policy de DELETE): virou `SECURITY DEFINER` com checagem ADMIN, organização e contagem de linhas.

## Coberto
Lançamento antigo, pagamento parcial, valor (aumento, igual ao pago, abaixo do pago bloqueado), conta, data (futura rejeitada, atômico), estorno (duplo bloqueado), cancelamento, exclusão (bloqueada com qualquer histórico de pagamento), gerado por recorrência travado, caixa total e LTV realizado inalterados após correção, SALES/PRODUCTION bloqueados, outra organização sem acesso, importado excluído e reversão de lote sem falha.

## Limites
- DRE e LTV foram verificados pelas bases (pagamentos não estornados, status e competência), não pelas funções TypeScript contra o banco.
- Reverter lote com item excluído marca o item como `REVERTED` (a entidade já não existe).
- Contratos gerados não foram exercitados (usada recorrência, mesma regra).
- Grants padrão do Supabase foram emulados; confirmar na VPS.

## Veredito
- **Local: READY.**
- **Produção: NOT READY** até aplicar a migration na VPS, rodar os testes lá e validar a tela na aplicação hospedada (pendente do proprietário).
