# Manutenção — limpeza de dados operacionais de teste

Esta pasta **não é aplicada automaticamente** em nenhum deploy — é
diferente de `supabase/migrations/`, que o EasyPanel/Supabase CLI aplica
em sequência. Os scripts aqui são executados manualmente, uma única vez,
pelo proprietário, quando a organização de teste precisar ser esvaziada
antes de iniciar a operação real. Nenhuma funcionalidade de "reset" existe
dentro do Qarvon OS — isto é deliberado (`docs/DECISIONS.md` #70).

## Scripts, nesta ordem

1. **`01_diagnostico.sql`** — só leitura. Mostra quantos registros serão
   removidos e quantos serão preservados, por tabela, para a organização
   informada. Execute sempre antes da limpeza, e confira os números batem
   com o que você espera (a organização de teste, não a real).
2. **`02_limpeza.sql`** — faz a remoção, dentro de uma única transação
   (`BEGIN`/`COMMIT`). Se qualquer passo falhar (ex.: uma FK inesperada,
   um erro de sintaxe), a transação inteira é desfeita automaticamente —
   nada fica parcialmente apagado. Idempotente: pode ser executado mais
   de uma vez sem erro (a segunda execução não encontra mais nada para
   remover).
3. **`03_validacao.sql`** — só leitura. Confirma que a limpeza funcionou:
   zero registros operacionais restantes para a organização, nenhum
   registro órfão, e que organizações/usuários/integrações/configurações
   não foram tocados.

## Como usar

Em todos os três scripts, substitua o placeholder `:org_id` pelo UUID
real da organização de teste (nunca a organização real) antes de
executar — ou passe via `psql -v org_id="'<uuid>'"` (a variável psql
`:org_id` já está preparada para isso nos três arquivos).

```bash
psql "$SUPABASE_DB_URL" -v org_id="'11111111-1111-1111-1111-111111111111'" -f supabase/maintenance/01_diagnostico.sql
# confira os números, só depois:
psql "$SUPABASE_DB_URL" -v org_id="'11111111-1111-1111-1111-111111111111'" -f supabase/maintenance/02_limpeza.sql
psql "$SUPABASE_DB_URL" -v org_id="'11111111-1111-1111-1111-111111111111'" -f supabase/maintenance/03_validacao.sql
```

## Suspender os jobs periódicos antes da limpeza

Os três cron jobs (`docs/DEPLOY_CHECKLIST.md` §7) podem criar ou alterar
registros da própria organização enquanto a limpeza roda, ou recriar
registros que a limpeza acabou de remover (ex.: o job de geração
financeira recriando uma mensalidade do contrato que a limpeza removeu
no mesmo instante). Nenhum deles tem um "modo de manutenção" embutido —
por isso, suspenda-os externamente no EasyPanel antes de rodar
`02_limpeza.sql`:

1. No EasyPanel, abra cada um dos três serviços do tipo **Cron Job**:
   - sincronização Meta Marketing (`/api/jobs/meta-marketing-sync`)
   - geração financeira (`/api/jobs/financial-generation`)
   - recorrência de produção (`/api/jobs/production-recurrence`)
2. **Pause/desative** o Cron Job (não precisa apagar — só impedir a
   próxima execução agendada) em cada um dos três.
3. Confirme que nenhuma execução está em andamento no momento (painel de
   execuções do EasyPanel) antes de iniciar a limpeza.
4. Execute `01_diagnostico.sql` → `02_limpeza.sql` → `03_validacao.sql`.
5. **Reative** os três Cron Jobs no EasyPanel.

Isto cobre só a organização de teste sendo limpa — se a mesma instância
já tiver uma organização real em operação, os jobs voltam a processá-la
normalmente assim que reativados (os jobs já são isolados por
organização, `docs/DECISIONS.md` #61/#64).

## O que é removido e o que é preservado

Ver o cabeçalho de cada script (`01_diagnostico.sql` em particular) para
a lista completa, tabela por tabela, com a justificativa de cada
decisão. Resumo:

**Removido** (dados operacionais da organização informada): clientes e
vínculos, leads/negócios/atividades/histórico comercial, propostas,
contratos e versões/histórico, contas a receber/pagar e
pagamentos/recebimentos, despesas recorrentes, tarefas de produção e
comentários/histórico, compromissos e agendamentos comerciais, métricas
de anúncios importadas (campanhas/conjuntos/anúncios/métricas diárias),
períodos de verba, logs de otimização/sincronização, alertas.

**Preservado**: organização, usuários/perfis/equipe, conexões OAuth do
Google Calendar, tokens cifrados da Meta (CAPI e Marketing), credenciais
do formulário comercial, **contas de anúncio da Meta** (`ad_accounts`) —
só o vínculo com o cliente removido é desfeito (`client_id = null`),
nunca a conta em si, categorias/centros de custo financeiros, catálogo
de serviços, modelos de contrato/relatório, etapas de pipeline/produção,
regras de disponibilidade da agenda, e toda a estrutura do banco
(migrations, triggers, RPCs, policies).
