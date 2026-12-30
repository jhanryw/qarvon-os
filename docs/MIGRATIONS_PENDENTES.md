# Migrations pendentes (executar manualmente no SQL Editor)

Antes de tudo, rode `supabase/maintenance/04_diagnostico_migrations_pendentes.sql` (somente leitura) e execute apenas as que retornarem `aplicada = false`, na ordem abaixo, parando no primeiro erro. As migrations 1–3 não são idempotentes; 4–5 usam `if not exists`.

## 1. `supabase/migrations/20261210090000_add_production_tasks_date_overlay_indexes.sql`

```sql
-- Auditoria de performance (fase 2): getAgendaRangeData
-- (lib/scheduling/queries.ts) passou a filtrar production_tasks por
-- capture_date/production_deadline no banco (antes buscava TODA tarefa de
-- produção da organização e filtrava em JavaScript). Sem índice, esse
-- filtro cairia em sequential scan em organizations com muitas tarefas
-- (cenário de referência: 1.000 tarefas) a cada carregamento de agenda.
-- Dois índices simples (um por coluna) em vez de um composto: o filtro é
-- um OR entre as duas colunas (capture_date no período OU
-- production_deadline no período), não um AND — um índice composto nas
-- duas colunas não ajudaria o lado do OR que não bate com a ordem das
-- colunas.
create index production_tasks_organization_id_capture_date_idx
  on public.production_tasks (organization_id, capture_date);

create index production_tasks_organization_id_production_deadline_idx
  on public.production_tasks (organization_id, production_deadline);
```

## 2. `supabase/migrations/20261211090000_create_get_aggregated_metrics_for_entities_rpc.sql`

```sql
-- Auditoria de performance (fase 4, frente A): getAggregatedMetricsForEntities
-- (lib/meta-marketing/queries.ts, fase 2) buscava TODAS as linhas diárias
-- cruas de ad_metrics_daily das entidades pedidas (entityIds.length × dias
-- do período, até 9.180 linhas no cenário de referência de 27 anúncios/365
-- dias) para somar em TypeScript. A fase 3 comprovou com PostgREST real que
-- isso é vulnerável a truncamento silencioso quando db-max-rows está
-- configurado (HTTP 200 com menos linhas que o total, sem erro) — a
-- correção da fase 3 (count: "exact" + falha explícita) apenas DETECTA o
-- problema, deixando o dashboard indisponível quando o limite é excedido.
--
-- Esta função agrega no próprio PostgreSQL: o resultado tem no máximo 1
-- linha por entityId pedido (nunca mais que alguns centenas, mesmo com
-- 365 dias de histórico), eliminando o risco de truncamento na origem em
-- vez de apenas detectá-lo, e reduzindo drasticamente o volume de dados
-- transferido pelo PostgREST (de até 9.180 linhas para até 270, no mesmo
-- cenário).
--
-- SECURITY INVOKER (não DEFINER): a função roda com o papel e a sessão de
-- quem chama, então as policies de RLS de ad_metrics_daily são aplicadas
-- normalmente — p_organization_id é um filtro explícito adicional (mesmo
-- padrão já usado no código TypeScript), nunca um substituto do RLS.
--
-- LEFT JOIN a partir de unnest(p_entity_ids): garante uma linha de saída
-- por entityId pedido, mesmo sem nenhuma métrica no período (nunca omite
-- uma entidade — mesma regra que o código TypeScript já seguia).
--
-- SUM() do Postgres ignora NULL e só retorna NULL se TODAS as linhas do
-- grupo forem NULL (ou não houver nenhuma linha) — reproduz exatamente a
-- regra de sumAggregatedMetrics (lib/meta-marketing/budget.ts): métricas
-- não aditivas (reach/frequency) continuam de fora, nunca somadas; spend
-- nunca é NULL no banco, então COALESCE(..., 0) apenas cobre o caso "sem
-- nenhuma linha" (equivalente ao reduce com valor inicial 0 em TypeScript).
create or replace function public.get_aggregated_metrics_for_entities(
  p_organization_id uuid,
  p_entity_type text,
  p_entity_ids uuid[],
  p_since date,
  p_until date
)
returns table (
  entity_id uuid,
  spend numeric,
  impressions bigint,
  clicks bigint,
  leads bigint,
  conversations_started bigint,
  purchases bigint,
  conversion_value numeric,
  add_to_cart bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    ids.entity_id,
    coalesce(sum(m.spend), 0) as spend,
    sum(m.impressions) as impressions,
    sum(m.clicks) as clicks,
    sum(m.leads) as leads,
    sum(m.conversations_started) as conversations_started,
    sum(m.purchases) as purchases,
    sum(m.conversion_value) as conversion_value,
    sum(m.add_to_cart) as add_to_cart
  from unnest(p_entity_ids) as ids(entity_id)
  left join public.ad_metrics_daily m
    on m.entity_id = ids.entity_id
    and m.organization_id = p_organization_id
    and m.entity_type = p_entity_type
    and m.date >= p_since
    and m.date <= p_until
  group by ids.entity_id;
$$;

grant execute on function public.get_aggregated_metrics_for_entities(uuid, text, uuid[], date, date) to authenticated;
```

## 3. `supabase/migrations/20261211100000_create_report_templates.sql`

```sql
-- Construtor avançado de relatórios (ETAPA 4,
-- docs/specs/03-meta-marketing.md §7) — persistência de modelos
-- personalizados e do modelo padrão por conta de anúncio. Não existia
-- nenhuma tabela de relatórios/templates/histórico antes desta migration
-- (confirmado em types/database.ts) — nenhum histórico de relatórios
-- GERADOS é criado aqui: a especificação só exige preservar um mecanismo
-- de histórico SE um já existisse, e nenhum existe; construir um agora
-- seria escopo não solicitado (CLAUDE.md §3).
--
-- `config` é JSONB com a ReportBuilderConfig inteira (bloco/métricas/
-- ranking/período/etc. — lib/meta-marketing/report-builder/types.ts) em
-- vez de colunas próprias por campo: a configuração é um documento
-- hierárquico que evolui junto com a UI (ex.: incorporar conversões
-- personalizadas no futuro sem reconstruir o módulo, requisito explícito
-- da ETAPA 4 §1) — normalizar cada campo em colunas obrigaria uma
-- migration a cada novo campo de configuração.
create table public.report_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  -- null = modelo disponível para qualquer conta do cliente/organização;
  -- preenchido = modelo (e "padrão") específico de uma conta.
  ad_account_id uuid,
  name text not null,
  config jsonb not null,
  is_default boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint report_templates_name_not_blank check (btrim(name) <> ''),

  constraint report_templates_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id)
);

create trigger report_templates_set_updated_at
  before update on public.report_templates
  for each row
  execute function public.set_updated_at();

create index report_templates_organization_id_idx
  on public.report_templates (organization_id);

create index report_templates_ad_account_id_idx
  on public.report_templates (ad_account_id);

-- Um único modelo padrão por conta de anúncio (requisito explícito:
-- "definir um modelo padrão por conta de anúncio") — índice único parcial
-- em vez de constraint de aplicação, para nunca depender só do frontend
-- para essa garantia (CLAUDE.md §4/§9). Um modelo padrão "global"
-- (ad_account_id null) não é restringido aqui: cada conta sem padrão
-- próprio pode cair em um padrão global sem ambiguidade de qual usar
-- (a aplicação sempre prioriza o padrão específico da conta sobre o
-- global).
create unique index report_templates_one_default_per_account
  on public.report_templates (ad_account_id)
  where is_default and ad_account_id is not null;

alter table public.report_templates enable row level security;

create policy report_templates_select_own_org
  on public.report_templates
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy report_templates_insert_own_org
  on public.report_templates
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_update_own_org
  on public.report_templates
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_delete_own_org
  on public.report_templates
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
```

## 4. `supabase/migrations/20261211110000_add_ad_sets_messaging_classification.sql`

```sql
-- Elegibilidade de campanhas para "Custo por conversa" (consolidado):
-- guarda a meta de desempenho (optimization_goal) e o destino de
-- conversão (destination_type) de cada conjunto de anúncios, lidos da
-- Marketing API. Ambas nullable e aditivas — nenhum dado existente é
-- alterado; ficam NULL até a próxima sincronização de estrutura da conta
-- (sem necessidade de reimportar métricas históricas).
begin;

alter table public.ad_sets
  add column if not exists optimization_goal text,
  add column if not exists destination_type text;

comment on column public.ad_sets.optimization_goal is
  'Meta de desempenho do conjunto na Meta (ex.: CONVERSATIONS, LEAD_GENERATION). NULL = ainda não sincronizado.';
comment on column public.ad_sets.destination_type is
  'Destino de conversão do conjunto na Meta (ex.: WHATSAPP, MESSENGER, INSTAGRAM_DIRECT, WEBSITE). NULL = ainda não sincronizado.';

commit;
```

## 5. `supabase/migrations/20261211120000_add_ad_sets_promoted_custom_event.sql`

```sql
-- Mapeamento de "resultado" por meta de desempenho: para conjuntos com
-- optimization_goal OFFSITE_CONVERSIONS/VALUE, o resultado (compra, lead...)
-- só é identificável pelo evento personalizado do promoted_object da
-- Meta. Coluna nullable e aditiva; NULL até a próxima sincronização de
-- estrutura da conta (sem backfill de métricas). Depende de
-- 20261211110000_add_ad_sets_messaging_classification.sql só por contexto
-- (colunas irmãs); é independente e idempotente.
begin;

alter table public.ad_sets
  add column if not exists promoted_custom_event_type text;

comment on column public.ad_sets.promoted_custom_event_type is
  'promoted_object.custom_event_type do conjunto na Meta (ex.: PURCHASE, LEAD). NULL = ausente ou ainda não sincronizado.';

commit;
```


## Masterplan 2027 — `supabase/migrations/20261213100000_block_inactive_users_and_fix_payment_registration.sql`

Só altera funções e uma policy; não modifica dados. Pode ser aplicada antes ou depois do deploy.

**Pré-requisito** (deve retornar `true`):

```sql
select exists (select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'receivable_payments' and column_name = 'reversed_at');
```

**Já aplicada?** (`true` = não reaplicar; o `create policy` falharia):

```sql
select exists (select 1 from pg_policies
  where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_self');
```

**Aplicar:** faça backup, copie o arquivo inteiro para o SQL Editor, precedido de `begin;` e seguido de `commit;`.

**Conferir:** com um usuário de teste, desative em Configurações → Equipe: a sessão aberta deve ir para "sem acesso"; reative e confirme o retorno. Em Financeiro, registre, estorne e registre novamente um recebimento de teste.

**Rollback:** executar `supabase/maintenance/rollback_20261213100000.sql` (reabre o acesso de inativos e a falha do estorno). Banimentos no Auth não são desfeitos por SQL: reative o usuário pela tela de Equipe.

## Cockpit — `20261215100000_executive_cockpit.sql`

Aplicar por último, depois da `20261214100400` (confere os pré-requisitos). Cria `executive_goals` (RLS só para acesso executivo) e `cockpit_job_status()`. Aplicar antes do deploy. Rollback: `supabase/maintenance/rollback_20261215100000.sql`.

## Fase 02 — correção do erro `current_profile_role() does not exist`

A função é criada pela `20261214100100`; as `100300` e `100400` dependem dela. O erro indica que a `100100` não foi aplicada: não executada, ou revertida por falta de um pré-requisito (a causa mais provável é `report_templates`, da `20261211100000`, que não constava como pré-requisito desta fase). Não crie a função à mão.

1. Rode `supabase/maintenance/06_diagnostico_fase02.sql` (somente leitura).
2. Execute **apenas** as linhas `false`, na ordem da coluna `ordem`, um arquivo por execução, parando no primeiro erro.
3. Se 8 for `true` e alguma de 9–12 `false`, pare: estado parcial, envie o resultado antes de continuar.

As `20261214100100`, `100300` e `100400` agora conferem os pré-requisitos e falham com mensagem explícita.

## Fase 02 — ordem obrigatória (depois das cinco `2026121[01]*` e da `20261213100000`)

Aplicar **todas antes do deploy do código**, uma por vez, cada arquivo em sua própria transação (`begin;` … `commit;`):

| Ordem | Arquivo | Conteúdo |
|---|---|---|
| 1 | `20261214100000_add_production_role.sql` | valor `PRODUCTION` (executar **sozinho, sem `begin`/`commit` junto do próximo**) |
| 2 | `20261214100100_role_permissions.sql` | RLS por papel, resumo de contratos, acesso executivo |
| 3 | `20261214100200_prevent_renewal_double_billing.sql` | trigger de renovação |
| 4 | `20261214100300_internal_clients.sql` | contas internas |
| 5 | `20261214100400_job_runs_and_system_alerts.sql` | execuções de jobs e alertas |

**Já aplicada?** `true` = não reaplicar (1 é seguro repetir):

```sql
select
  exists (select 1 from pg_policies where policyname = 'role_admin_only') as m2,
  exists (select 1 from pg_trigger where tgname = 'skip_duplicate_renewal_charge') as m3,
  exists (select 1 from information_schema.columns where table_name = 'clients' and column_name = 'is_internal') as m4,
  to_regclass('public.job_runs') is not null as m5;
```

**Antes da 3:** rodar `supabase/maintenance/05_diagnostico_cobrancas_duplicadas.sql` (somente leitura). Nada existente é alterado; duplicidades encontradas são tratadas manualmente.

**Entre a migration e o deploy:** usuários `SALES` veem vazias as telas de contratos e financeiro da versão antiga.

**Conceder acesso executivo** (um comando por sócio):

```sql
insert into public.executive_access (profile_id, organization_id)
select id, organization_id from public.profiles where email = '<email do sócio>' and active;
```

**Rollback** (primeiro voltar o código, depois em ordem inversa): `rollback_20261214100400.sql`, `rollback_20261214100300.sql`, `rollback_20261214_b13_b22.sql` (3 e 2). O valor de enum `PRODUCTION` permanece; troque antes o papel de quem o usa. O rollback apaga concessões executivas, classificação de contas e histórico de execuções.

## Financeiro A e B (2026-12-14)

Depois de `20261214100100` e das demais anteriores, **antes do deploy**, uma por vez:

1. `supabase/migrations/20261216100000_add_non_operating_dre_group.sql` (sozinha)
2. `supabase/migrations/20261216100100_financial_entries.sql`

Faça backup antes. Não altera valores existentes; insere categorias iniciais. O código novo não funciona sem elas (financeiro, dashboard e cockpit). Rollback: `supabase/maintenance/rollback_20261216100100.sql`.

## Financeiro C (2026-12-14)

3. `supabase/migrations/20261217100000_client_ltv_and_recurrence_edit.sql` — depois de `20261216100100`, antes do deploy.

Não altera valores existentes. O código novo não funciona sem ela no perfil do cliente. Se a criação de `receivables_single_origin` falhar, há título com contrato e recorrência: não force, investigue. Rollback: `supabase/maintenance/rollback_20261217100000.sql` (apaga LTVs informados).

## Conclusão do financeiro (2026-12-14)

4. `supabase/migrations/20261218100000_recurrence_series_imports_checklist.sql` — depois de `20261217100000`, antes do deploy.

### Ordem de implantação
1. Backup do banco (e confirmar que restaura).
2. Aplicar, uma por vez: `20261216100000` (sozinha, adiciona valor de enum), `20261216100100`, `20261217100000`, `20261218100000`.
3. Deploy do código. O código novo não funciona sem as quatro (financeiro, dashboard, Cockpit, perfil do cliente).
4. Smoke tests.

### Antes de aplicar
- Backup completo do banco, com restauração conferida.
- Pré-requisito: as migrations anteriores (Masterplan, Fase 02 e `20261215100000`) já aplicadas. As novas param sozinhas se faltar base.
- Anotar, para comparar depois: saldo de caixa, MRR, DRE do último mês fechado, número de contratos ativos, de recebíveis e de pagáveis.
- Verificado localmente: o código anterior (commit 15b3384) funciona com o banco recém-migrado, inclusive o job financeiro. Pode haver intervalo entre migrations e deploy.

### Smoke tests na VPS
Use registros com "TESTE" na descrição e estorne/cancele ao final.
1. **Acesso:** ADMIN abre `/financeiro`, `/financeiro/fluxo`, `/financeiro/importar`, `/financeiro/implantacao`, `/dashboard` e um perfil de cliente; o Cockpit abre para quem tem acesso executivo.
2. **Permissões:** SALES e PRODUCTION são redirecionados de `/financeiro`, `/dashboard` e `/cockpit`, e não veem o financeiro no perfil do cliente.
3. **Contratos existentes:** mesma quantidade, valores e status; MRR, caixa e DRE iguais aos anotados.
4. **Lançamento sem cliente:** criar uma receita de TESTE; aparece em Lançamentos e não entra no MRR.
5. **Saldo de abertura:** informar em uma conta e conferir o saldo.
6. **Parcial e estorno:** pagar metade da receita, conferir "parcial", estornar e conferir o saldo.
7. **Transferência:** entre duas contas; saldo total e DRE não mudam.
8. **Recorrência:** criar de TESTE, editar "somente este mês" e "este e próximos", gerar contas do mês duas vezes (sem duplicar), encerrar a série.
9. **Projeção:** 30 a 365 dias; o lançamento de TESTE aparece; vencidos ficam fora da base.
10. **LTV histórico:** salvar em um cliente; caixa, DRE e lançamentos não mudam. Registro é só de inclusão: use um valor verdadeiro, ou reverta importando-o por CSV.
11. **Importação:** baixar modelo, importar 1 despesa de TESTE, reimportar o mesmo arquivo (recusado), reverter o lote.
12. **Jobs:** executar o cron financeiro (`POST /api/jobs/financial-generation`) e o de produção pelo EasyPanel; resposta `success: true`, todos os `error` nulos, e o checklist/Cockpit mostra a execução.

### Em caso de falha
Parar, não seguir para o próximo passo, guardar os logs do EasyPanel e o erro do SQL.
- **Migration falhou:** no SQL Editor cada script roda como uma transação (com `psql`, use `-1 -v ON_ERROR_STOP=1`); confirme que nada ficou parcial antes de repetir. Não aplique as seguintes. O código antigo continua no ar.
- **Falha após o deploy:** voltar o código no EasyPanel para 15b3384 (ou `git revert` do commit, sem force push).

### Rollback
Primeiro o código. O banco novo pode ficar, **desde que ainda não existam lançamentos sem cliente/fornecedor nem receitas recorrentes**: com eles, o código antigo falha em `/financeiro/receber` e na geração de despesas recorrentes (verificado localmente). Nesse caso prefira corrigir adiante.
Para desfazer o banco: `rollback_20261218100000.sql`, `rollback_20261217100000.sql`, `rollback_20261216100100.sql`, nessa ordem (o último para, sem alterar nada, se houver lançamentos sem cliente/fornecedor; apaga transferências). Apagam lotes, CAC, LTVs informados e confirmações. O valor de enum `NON_OPERATING` permanece.

### Riscos
- Nada validado na VPS; sem teste com o volume real (consultas param com aviso se o PostgREST truncar linhas).
- Recorrências divididas antes de `20261218100000` ficam como séries separadas.

## Mesa comercial: `supabase/migrations/20270117100000_commercial_records.sql` (27/12/2026)

- **Diagnóstico (só leitura):** `supabase/maintenance/17_diagnostico_pendentes_lancamento.sql`.
- **Ordem:** depois das migrations `20270116*`. Publicar o código só depois de aplicada.
- **Impacto:** cria a tabela `commercial_records` e a função `save_commercial_record`; não altera tabelas existentes.
- **Backup:** faça o backup usual do banco antes.
- **Verificação:** `select to_regclass('public.commercial_records'), to_regprocedure('public.save_commercial_record(uuid,text,jsonb,text)');` não deve retornar nulos; depois salve um diagnóstico em um lead de teste.
- **Rollback:** `drop function public.save_commercial_record(uuid,text,jsonb,text); drop table public.commercial_records;` — apaga os diagnósticos e negociações já gravados (exporte antes).

```sql
-- Diagnóstico comercial e propostas (deal) por lead. Aditiva: uma tabela e uma RPC.
-- Registros são versionados e imutáveis (sem grant de UPDATE/DELETE); mudar é criar versão.
-- DEAL contém custos e margem internos: só ADMIN lê e grava.
-- Exclusão do lead (rotina controlada) leva os registros junto por cascade.

create table public.commercial_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lead_id uuid not null,
  kind text not null check (kind in ('DIAGNOSIS', 'DEAL')),
  version integer not null check (version > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 100000),
  engine_version text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (lead_id, organization_id) references public.leads (id, organization_id) on delete cascade,
  unique (lead_id, kind, version)
);
create index commercial_records_org_lead on public.commercial_records (organization_id, lead_id, kind, version desc);

alter table public.commercial_records enable row level security;
revoke all on public.commercial_records from anon, authenticated;
grant select on public.commercial_records to authenticated;

create policy commercial_records_read on public.commercial_records for select to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and (public.current_profile_role() = 'ADMIN' or (public.current_profile_role() = 'SALES' and kind = 'DIAGNOSIS'))
  );

create or replace function public.save_commercial_record(p_lead_id uuid, p_kind text, p_data jsonb, p_engine_version text)
returns public.commercial_records language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := public.current_profile_organization_id();
  v_role public.user_role := public.current_profile_role();
  v_row public.commercial_records;
begin
  if v_org is null or v_role is null
     or not (v_role = 'ADMIN' or (v_role = 'SALES' and p_kind = 'DIAGNOSIS')) then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  -- trava o lead: serializa a numeração de versões
  perform 1 from public.leads where id = p_lead_id and organization_id = v_org for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.commercial_records (organization_id, lead_id, kind, version, data, engine_version, created_by)
  select v_org, p_lead_id, p_kind, coalesce(max(r.version), 0) + 1, p_data, p_engine_version, auth.uid()
    from public.commercial_records r where r.lead_id = p_lead_id and r.kind = p_kind
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.save_commercial_record(uuid, text, jsonb, text) from public, anon;
grant execute on function public.save_commercial_record(uuid, text, jsonb, text) to authenticated;
```

## `supabase/migrations/20270118100000_intelligence_engine.sql` — motor de notificações (Etapa 1)

- Pendente. Requer `20270116100100` e `20270116100300`. Conferir antes com `supabase/maintenance/17_diagnostico_pendentes_lancamento.sql`.
- Aplicar **antes** de publicar o código. Rollback: `supabase/maintenance/rollback_20270118100000.sql` (voltar o código antes).

## `supabase/migrations/20270119100000_daily_reports_link_clicks.sql` — motor de notificações (Etapa 2)

- Pendente. Requer `20270118100000`. Adiciona `ad_metrics_daily.link_clicks`, atualiza `meta_sync_commit` e cria `client_daily_reports`.
- Aplicar **antes** de publicar o código. Rollback: `supabase/maintenance/rollback_20270119100000.sql` (voltar o código antes).

## `supabase/migrations/20270120100000_whatsapp_messages.sql` — histórico de envios de teste do WhatsApp

- Pendente. Aditiva e independente das anteriores pendentes: cria só `whatsapp_messages` (RLS: ADMIN lê a própria organização; grava só o servidor).
- Sem ela o envio funciona; a tela informa "Histórico indisponível". Rollback: `supabase/maintenance/rollback_20270120100000.sql`.
