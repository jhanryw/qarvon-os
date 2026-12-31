# Relatório de testes (30/12/2026)

Tudo em ambiente descartável, com Graph API simulada. Nenhum envio real, nenhum acesso à produção.

| Verificação | Resultado |
|---|---|
| Migrations do zero + `supabase/tests/database/connect.sql` | 29 verificações ok |
| Unitários `lib/connect/connect.test.ts` | 21/21 |
| Integração `E2E_ONLY=connect bash supabase/tests/e2e/run.sh` | 31/31 (inclui os unitários) |
| Navegador `E2E_SCRIPTS=connect bash supabase/tests/e2e/run.sh` | 35/35 |

Não coberto: popup real do Embedded Signup, respostas reais da Meta, IA real, SGA, ERP, carga.
