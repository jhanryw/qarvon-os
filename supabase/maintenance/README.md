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

## Como usar — SQL Editor do Supabase Studio

Os quatro scripts (incluindo `00_eventos_google_calendar_para_conferencia.sql`)
são SQL puro — **sem nenhum metacomando de `psql`** (`\set`, `\echo`, `\if`
etc.) — feitos para colar direto no **SQL Editor do Supabase Studio** e
clicar em "Run". O `psql` da linha de comando não é necessário.

O UUID da organização alvo já vem **escrito no início de cada script**,
num bloco fácil de localizar:

```sql
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
```

(em `02_limpeza.sql`, o mesmo UUID aparece em
`select set_config('qarvon.limpeza_org_id', '...', false);`, logo após o
`begin;`). **Confira esse UUID antes de rodar** — ele já está preenchido
com o `organization_id` da Qarvon Media; só troque se for usar os
scripts para outra organização.

Ordem de execução:

1. `00_eventos_google_calendar_para_conferencia.sql` — confira
   manualmente no Google Calendar os eventos listados (cada um tem
   `google_event_id` preenchido) e cancele os que forem de teste.
2. `01_diagnostico.sql` — confira os números antes de prosseguir.
3. `02_limpeza.sql` — só depois de confirmar o diagnóstico e o backup.
4. `03_validacao.sql` — confirma que a limpeza funcionou.

Os scripts 00/01/03 (só leitura) são divididos em BLOCOS (comentários
`==== BLOCO N/M ====`), cada um terminando em `;`. Dependendo da versão
do SQL Editor, rodar o arquivo inteiro de uma vez pode mostrar só o
resultado do último `SELECT` — se isso acontecer, selecione o texto de
um bloco por vez (do `with org as (` até o `;` dele) e rode só a
seleção ("Run selected query" / Cmd/Ctrl+Enter) para ver o resultado de
cada bloco. `02_limpeza.sql` é um único `BEGIN...COMMIT` — rode-o
inteiro de uma vez (não há múltiplos resultados a conferir nele).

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
